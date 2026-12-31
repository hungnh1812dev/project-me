import { cookies } from 'next/headers';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { CV_COMMON_TEXT_MOCK } from '@/apis/server/graphql/mocks/CvCommonText.mock';
import { NOT_FOUND_PAGE_MOCK } from '@/apis/server/graphql/mocks/NotFoundPage.mock';
import { WEB_SESSION_COOKIE_NAME } from '@/config/auth/Auth.constants';
import { loadNotFoundText } from '@/features/not-found/NotFoundPage.server';
import { readSealedSessionRole } from '@/features/session/cookie/SealedCookie.server';
import { readWebSession } from '@/features/session/state/WebSession.server';

import { CV_COMMON_TEXT_QUERY } from './Cv.graphql';
import {
  answerOwnerCvRead,
  CV_ROBOTS_METADATA,
  isOwnerViewingCv,
  loadCvPageText,
  parseCvDocumentId,
} from './Cv.server';

vi.mock('server-only', () => ({}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T>(fn: T) => fn,
}));
vi.mock('@/apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<() => Promise<unknown>>(),
  requireRootField: vi.fn<() => undefined>(),
}));

vi.mock('next/headers', () => ({ cookies: vi.fn<typeof cookies>() }));
vi.mock('@/features/not-found/NotFoundPage.server', () => ({
  loadNotFoundText: vi.fn<typeof loadNotFoundText>(),
}));
vi.mock('@/features/session/cookie/SealedCookie.server', () => ({
  readSealedSessionRole: vi.fn<typeof readSealedSessionRole>(),
  withSetCookies: (response: Response, setCookies: string[]) => {
    for (const line of setCookies) response.headers.append('Set-Cookie', line);
    return response;
  },
}));
vi.mock('@/features/session/state/WebSession.server', () => ({
  readWebSession: vi.fn<typeof readWebSession>(),
  isOwnerAccount: (account: { role: string }) => account.role === 'owner',
}));

const DOCUMENT_ID = '3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34';

describe('parseCvDocumentId', () => {
  it('returns a UUID as is and anything else as null', () => {
    expect(parseCvDocumentId(DOCUMENT_ID)).toBe(DOCUMENT_ID);
    expect(parseCvDocumentId('mock-page-cv')).toBeNull();
    expect(parseCvDocumentId(`${DOCUMENT_ID} `)).toBeNull();
    expect(parseCvDocumentId(undefined)).toBeNull();
  });
});

describe('CV_ROBOTS_METADATA', () => {
  it('keeps crawlers and archives out', () => {
    expect(CV_ROBOTS_METADATA).toEqual({
      robots: { index: false, follow: false, noarchive: true, nosnippet: true },
    });
  });
});

describe('loadCvPageText', () => {
  beforeEach(() => {
    vi.mocked(loadNotFoundText).mockResolvedValue(NOT_FOUND_PAGE_MOCK.notFoundText);
  });

  it('hands over the not-found text next to the labels', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({ cvCommonText: CV_COMMON_TEXT_MOCK.cvCommonText });
    expect((await loadCvPageText()).notFoundText).toEqual(NOT_FOUND_PAGE_MOCK.notFoundText);
  });

  it('keeps the labels when the not-found text could not load', async () => {
    vi.mocked(loadNotFoundText).mockResolvedValue(null);
    vi.mocked(executeGraphql).mockResolvedValue({ cvCommonText: CV_COMMON_TEXT_MOCK.cvCommonText });
    const loaded = await loadCvPageText();
    expect(loaded.notFoundText).toBeNull();
    expect(loaded.text?.print).toBe(CV_COMMON_TEXT_MOCK.cvCommonText.text.print);
  });

  it('reads the labels with their mock key and keeps noCvText as stored', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      cvCommonText: {
        ...CV_COMMON_TEXT_MOCK.cvCommonText,
        noCvText: '<p>none</p>',
      },
    });
    const { text } = await loadCvPageText();
    expect(vi.mocked(executeGraphql).mock.lastCall).toMatchObject([
      CV_COMMON_TEXT_QUERY,
      { mock: 'cv-common-text' },
    ]);
    expect(text?.noCvText).toBe('<p>none</p>');
    expect(text?.print).toBe(CV_COMMON_TEXT_MOCK.cvCommonText.text.print);
  });

  it('drops noCvText when it has no text', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      cvCommonText: { ...CV_COMMON_TEXT_MOCK.cvCommonText, noCvText: '<script>x()</script>' },
    });
    expect((await loadCvPageText()).text?.noCvText).toBeNull();
  });

  it('leaves noCvText null when the field is missing', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      cvCommonText: { ...CV_COMMON_TEXT_MOCK.cvCommonText, noCvText: null },
    });
    expect((await loadCvPageText()).text?.noCvText).toBeNull();
  });

  it('answers null text when the read fails', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(new Error('down'));
    expect((await loadCvPageText()).text).toBeNull();
  });
});

describe('isOwnerViewingCv', () => {
  const withCookie = (value: string | undefined) =>
    vi.mocked(cookies).mockResolvedValue({
      get: (name: string) =>
        name === WEB_SESSION_COOKIE_NAME && value !== undefined ? { name, value } : undefined,
    } as never);

  it('is true only when the sealed role is the owner, read with no session call', async () => {
    withCookie('sealed');
    vi.mocked(readSealedSessionRole).mockReturnValue('owner');
    expect(await isOwnerViewingCv()).toBe(true);
    expect(readSealedSessionRole).toHaveBeenCalledWith('sealed');
    expect(readWebSession).not.toHaveBeenCalled();
  });

  it.each([['reader'], ['editor'], [null]])('is false for the role %s', async (role) => {
    withCookie('sealed');
    vi.mocked(readSealedSessionRole).mockReturnValue(role);
    expect(await isOwnerViewingCv()).toBe(false);
  });

  it('is false with no cookie', async () => {
    withCookie(undefined);
    vi.mocked(readSealedSessionRole).mockReturnValue(null);
    expect(await isOwnerViewingCv()).toBe(false);
    expect(readSealedSessionRole).toHaveBeenCalledWith(undefined);
  });
});

describe('answerOwnerCvRead', () => {
  const context = (documentId: string) => ({
    request: new Request('https://site.test/api/v1/cv'),
    body: {},
    visitor: { ip: undefined, userAgent: undefined },
    params: { documentId },
  });
  const signedIn = (role: string) =>
    vi.mocked(readWebSession).mockResolvedValue({
      status: 'signed-in',
      account: { role } as never,
      accessToken: 'tok',
      setCookies: ['s=1'],
    });
  const readForOwner = vi.fn<(token: string, id: string) => Promise<unknown>>();

  beforeEach(() => readForOwner.mockReset());

  it('answers 200 with the read, the token and the id, and the session cookies', async () => {
    signedIn('owner');
    readForOwner.mockResolvedValue({ ok: true });
    const response = await answerOwnerCvRead(context(DOCUMENT_ID), readForOwner);
    expect(readForOwner).toHaveBeenCalledWith('tok', DOCUMENT_ID);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.getSetCookie()).toEqual(['s=1']);
  });

  it('answers 401 with no session, for any id, and reads nothing', async () => {
    vi.mocked(readWebSession).mockResolvedValue({ status: 'signed-out', setCookies: [] });
    await expect(answerOwnerCvRead(context('x'), readForOwner)).rejects.toMatchObject({
      errorCode: 'BFF_SESSION_REQUIRED',
    });
    expect(readForOwner).not.toHaveBeenCalled();
  });

  it.each([
    ['a session that is not the owner', 'reader', DOCUMENT_ID, null],
    ['a malformed id', 'owner', 'x', null],
    ['a read with no CV', 'owner', DOCUMENT_ID, null],
  ])('answers the same 404 for %s', async (_name, role, documentId, read) => {
    signedIn(role);
    readForOwner.mockResolvedValue(read);
    await expect(answerOwnerCvRead(context(documentId), readForOwner)).rejects.toMatchObject({
      errorCode: 'BFF_NOT_FOUND',
      statusCode: 404,
      setCookies: ['s=1'],
    });
  });
});
