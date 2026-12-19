'use client';

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { OWNER_ROLE_SLUG } from '@/config/auth/Auth.constants';
import { useWebSession } from '@/features/session';

import { CV_QUERY_KEY } from './useOwnerCvRead';

const RELOAD_KEY_STORAGE = 'cv-session-reload-key';

/**
 * Loads the page again when the browser's settled session is not the one the server rendered for
 * (sign-in on the not-found page, sign-out or an ended session on a CV), and drops every CV read.
 * It asks once per pair of values, kept in `sessionStorage` so a reload cannot loop (a failed session
 * read settles anonymous on every load); a match clears the key, so a later change reloads again.
 */
export function CvSessionReload({ isRenderedForOwner }: { isRenderedForOwner: boolean }) {
  const { status, user } = useWebSession();
  const queryClient = useQueryClient();
  const isOwnerSession = status === 'authenticated' && user?.role === OWNER_ROLE_SLUG;

  useEffect(() => {
    if (status === 'unknown') return;
    if (isOwnerSession === isRenderedForOwner) {
      window.sessionStorage.removeItem(RELOAD_KEY_STORAGE);
      return;
    }
    const reloadKey = `${isOwnerSession}/${isRenderedForOwner}`;
    if (window.sessionStorage.getItem(RELOAD_KEY_STORAGE) === reloadKey) return;
    window.sessionStorage.setItem(RELOAD_KEY_STORAGE, reloadKey);
    queryClient.removeQueries({ queryKey: [CV_QUERY_KEY] });
    // A router refresh keeps the not-found boundary of the segment, so only a full load renders the CV.
    window.location.reload();
  }, [status, isOwnerSession, isRenderedForOwner, queryClient]);

  return null;
}
