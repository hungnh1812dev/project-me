'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';

import { clientApi, type BffPath } from '@/apis/client/Api.client';
import { API_ERROR_CODES, WebApiError } from '@/apis/WebApi.errors';
import { useWebSession, type WebSession } from '@/features/session';

/** The first key part of every CV read, so one call drops them all. */
export const CV_QUERY_KEY = 'cv';

export type OwnerCvRead<T> =
  | { state: 'loading' }
  | { state: 'cv'; data: T }
  | { state: 'not-found' }
  | { state: 'no-cv-live' };

/** Who the data belongs to, so one account's cache entry is never read by another. */
function actorKeyOf({ status, user }: WebSession): string {
  return status === 'authenticated' && user !== null ? `account:${user.id}` : 'no-account';
}

const isErrorCode = (error: unknown, code: string) =>
  error instanceof WebApiError && error.errorCode === code;

/**
 * The owner's CV through the BFF, dropped from memory as soon as nothing shows it. A session that
 * ended (`BFF_SESSION_REQUIRED`) keeps the page loading and asks the server for a new render.
 * `titleOf` gives the document title once the CV has loaded; an empty title leaves it unchanged.
 */
export function useOwnerCvRead<T>({
  endpoint,
  titleOf,
}: {
  endpoint: BffPath;
  titleOf: (data: T) => string;
}): OwnerCvRead<T> {
  const router = useRouter();
  const session = useWebSession();
  const actor = actorKeyOf(session);
  const { data, error, isError } = useQuery({
    queryKey: [CV_QUERY_KEY, endpoint, actor],
    queryFn: async () => (await clientApi.get<T>(endpoint)).data,
    retry: false,
    gcTime: 0,
    // The actor in the key changes when the session settles; reading earlier would read twice.
    enabled: session.status !== 'unknown',
  });
  const isSessionRequired = isError && isErrorCode(error, API_ERROR_CODES.BFF.SESSION_REQUIRED);
  const title = data === undefined ? '' : titleOf(data);

  useEffect(() => {
    if (isSessionRequired) router.refresh();
  }, [isSessionRequired, router]);

  useEffect(() => {
    if (title !== '') document.title = title;
  }, [title]);

  if (data !== undefined) return { state: 'cv', data };
  if (!isError || isSessionRequired) return { state: 'loading' };
  return isErrorCode(error, API_ERROR_CODES.BFF.NOT_FOUND)
    ? { state: 'not-found' }
    : { state: 'no-cv-live' };
}
