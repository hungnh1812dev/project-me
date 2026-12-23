import 'server-only';

import { cache } from 'react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';

import { BffError } from '@/apis/server/bff/Bff.errors';
import type { BffContext } from '@/apis/server/bff/BffRoute.server';
import { executeGraphql, requireRootField } from '@/apis/server/graphql/Graphql.server';
import {
  BFF_ERROR_CODES,
  OWNER_ROLE_SLUG,
  WEB_SESSION_COOKIE_NAME,
} from '@/config/auth/Auth.constants';
import type { NotFoundText } from '@/features/not-found/NotFoundPage.graphql';
import { loadNotFoundText } from '@/features/not-found/NotFoundPage.server';
import {
  readSealedSessionRole,
  withSetCookies,
} from '@/features/session/cookie/SealedCookie.server';
import { isOwnerAccount, readWebSession } from '@/features/session/state/WebSession.server';
import { hasHtmlText } from '@/lib/html-parser/HTMLParser.server';

import { CV_COMMON_TEXT_QUERY, CvCommonText, CvCommonTextRaw } from './Cv.graphql';

/** The meta tag of every `/cv` response, the not-found one included (public-site PS-5). */
export const CV_ROBOTS_METADATA: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

const CV_DOCUMENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The one UUID check of the page and the BFF: the id, or `null` when `value` is not a UUID. */
export function parseCvDocumentId(value: unknown): string | null {
  return typeof value === 'string' && CV_DOCUMENT_ID_PATTERN.test(value) ? value : null;
}

/**
 * Whether the signed session cookie names the owner: a display gate for the page shell, never
 * access control (the CV itself comes only from the BFF, ADR 0028 decision 1.6).
 */
export async function isOwnerViewingCv(): Promise<boolean> {
  const sessionCookie = (await cookies()).get(WEB_SESSION_COOKIE_NAME)?.value;
  return readSealedSessionRole(sessionCookie) === OWNER_ROLE_SLUG;
}

export interface CvPageText {
  /** `null` when the read failed (`executeGraphql` logged it). */
  text: CvCommonText | null;
  notFoundText: NotFoundText | null;
}

/**
 * The labels of every CV page, `noCvText` null when it has no text, and the not-found text; each fails alone, so
 * one failure never fails the page (public-site PS-2). One read per render.
 */
export const loadCvPageText = cache(async (): Promise<CvPageText> => {
  const [text, notFoundText] = await Promise.all([loadCvCommonText(), loadNotFoundText()]);
  return { text, notFoundText };
});

async function loadCvCommonText(): Promise<Record<string, string | null> | null> {
  try {
    const { cvCommonText } = await executeGraphql<{ cvCommonText: CvCommonTextRaw }>(
      CV_COMMON_TEXT_QUERY,
      { mock: 'cv-common-text', resolveData: requireRootField('cvCommonText') },
    );

    const text = cvCommonText.text;

    if (text) {
      text['noCvText'] = hasHtmlText(cvCommonText.noCvText) ? cvCommonText.noCvText : null;
    }
    return text;
  } catch {
    return null;
  }
}

/**
 * The one BFF answer of a CV route, in the PS-10 order: no session is `401 BFF_SESSION_REQUIRED`
 * for any id; then one `404 BFF_NOT_FOUND`, the same for a non-owner session, a malformed id and
 * a read that answers `null` (unknown, unpublished or deleted); otherwise `200` with the read.
 */
export async function answerOwnerCvRead<T>(
  { request, params }: BffContext<unknown>,
  readForOwner: (accessToken: string, documentId: string) => Promise<T | null>,
): Promise<Response> {
  const read = await readWebSession(request);
  if (read.status === 'signed-out')
    throw new BffError(BFF_ERROR_CODES.SESSION_REQUIRED, {}, read.setCookies);
  const documentId = parseCvDocumentId(params['documentId']);
  if (!isOwnerAccount(read.account) || documentId === null) {
    throw new BffError(BFF_ERROR_CODES.NOT_FOUND, {}, read.setCookies);
  }
  const data = await readForOwner(read.accessToken, documentId);
  if (data === null) throw new BffError(BFF_ERROR_CODES.NOT_FOUND, {}, read.setCookies);
  return withSetCookies(Response.json(data), read.setCookies);
}
