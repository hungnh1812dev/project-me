'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';

import { OWNER_ROLE_SLUG } from '@/configs/Auth.constants';
import { useWebSession } from '@/features/session';

import { CV_QUERY_KEY } from './useOwnerCvRead';

/**
 * Loads the page again when the browser's settled session is not the one the server rendered for
 * (sign-in on the not-found page, sign-out or an ended session on a CV), and drops every CV read.
 * It asks once per pair of values, so it cannot loop.
 */
export function CvSessionReload({ isRenderedForOwner }: { isRenderedForOwner: boolean }) {
  const { status, user } = useWebSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const lastReloadKey = useRef<string | null>(null);
  const isOwnerSession = status === 'authenticated' && user?.role === OWNER_ROLE_SLUG;

  useEffect(() => {
    if (status === 'unknown' || isOwnerSession === isRenderedForOwner) return;
    const reloadKey = `${isOwnerSession}/${isRenderedForOwner}`;
    if (lastReloadKey.current === reloadKey) return;
    lastReloadKey.current = reloadKey;
    queryClient.removeQueries({ queryKey: [CV_QUERY_KEY] });
    router.refresh();
  }, [status, isOwnerSession, isRenderedForOwner, queryClient, router]);

  return null;
}
