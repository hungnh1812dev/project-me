import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { readWebSession } from '@/features/session/state/WebSession.server';

import { answerCvRead, loadPageCvForOwner } from './PageCv.data';
import { PAGE_CV_VISITOR_QUERY } from './PageCv.graphql';

vi.mock('@/apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<typeof executeGraphql>(),
  requireRootField: () => (data: unknown) => data,
}));

vi.mock('@/features/session/state/WebSession.server', () => ({
  readWebSession: vi.fn<typeof readWebSession>(),
  isOwnerAccount: (account: { role: string }) => account.role === 'owner',
}));

const DOCUMENT_ID = '3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34';
const CV = { ...PAGE_CV_MOCK.pageCvA, documentId: DOCUMENT_ID };

const signedIn = (role: string, setCookies: string[] = []) =>
  vi.mocked(readWebSession).mockResolvedValue({
    status: 'signed-in',
    account: { role } as never,
    accessToken: 'tok-1',
    setCookies,
  });

beforeEach(() => vi.clearAllMocks());

describe('loadPageCvForOwner', () => {
  it('reads the CV and the profile with the token, uncached, the id only as a variable', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({ pageCvA: CV, cvProfile: null });

    const data = await loadPageCvForOwner('tok-1', DOCUMENT_ID);

    expect(vi.mocked(executeGraphql).mock.lastCall).toMatchObject([
      PAGE_CV_VISITOR_QUERY,
      { accessToken: 'tok-1', variables: { documentId: DOCUMENT_ID } },
    ]);
    expect(vi.mocked(executeGraphql).mock.lastCall?.[1]).not.toHaveProperty('mock');
    expect(data).toMatchObject({ pageCvA: { documentId: DOCUMENT_ID }, cvProfile: null });
  });

  it('is null when no published CV has the id', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({ pageCvA: null, cvProfile: null });
    expect(await loadPageCvForOwner('tok-1', DOCUMENT_ID)).toBeNull();
  });
});

describe('answerCvRead', () => {
  const context = {
    request: new Request('https://site.test/api/v1/cv'),
    body: {},
    visitorIp: undefined,
    params: { documentId: DOCUMENT_ID },
  };

  it('answers the owner the CV and passes a rotated cookie on', async () => {
    signedIn('owner', ['web_session=new; Path=/']);
    vi.mocked(executeGraphql).mockResolvedValue({ pageCvA: CV, cvProfile: null });

    const response = await answerCvRead(context);

    expect(await response.json()).toMatchObject({ pageCvA: { documentId: DOCUMENT_ID } });
    expect(response.headers.getSetCookie()).toEqual(['web_session=new; Path=/']);
  });

  it('refuses with BFF_SESSION_REQUIRED, keeping the cleared cookie, when signed out', async () => {
    vi.mocked(readWebSession).mockResolvedValue({
      status: 'signed-out',
      setCookies: ['web_session=; Max-Age=0'],
    });

    await expect(answerCvRead(context)).rejects.toMatchObject({
      errorCode: 'BFF_SESSION_REQUIRED',
      setCookies: ['web_session=; Max-Age=0'],
    });
    expect(executeGraphql).not.toHaveBeenCalled();
  });

  it('answers 401 before parsing the id, for a malformed id too', async () => {
    vi.mocked(readWebSession).mockResolvedValue({ status: 'signed-out', setCookies: [] });
    await expect(
      answerCvRead({ ...context, params: { documentId: 'not-a-uuid' } }),
    ).rejects.toMatchObject({ errorCode: 'BFF_SESSION_REQUIRED' });
  });

  it('answers BFF_NOT_FOUND to a session that is not the owner, without asking cms-api', async () => {
    signedIn('reader');
    await expect(answerCvRead(context)).rejects.toMatchObject({
      errorCode: 'BFF_NOT_FOUND',
      statusCode: 404,
    });
    expect(executeGraphql).not.toHaveBeenCalled();
  });

  it('answers BFF_NOT_FOUND for a malformed id without asking cms-api', async () => {
    signedIn('owner');
    await expect(
      answerCvRead({ ...context, params: { documentId: '../graphql' } }),
    ).rejects.toMatchObject({ errorCode: 'BFF_NOT_FOUND' });
    expect(executeGraphql).not.toHaveBeenCalled();
  });

  it('answers the same BFF_NOT_FOUND when no published CV has the id', async () => {
    signedIn('owner', ['web_session=new; Path=/']);
    vi.mocked(executeGraphql).mockResolvedValue({ pageCvA: null, cvProfile: null });

    await expect(answerCvRead(context)).rejects.toMatchObject({
      errorCode: 'BFF_NOT_FOUND',
      statusCode: 404,
      setCookies: ['web_session=new; Path=/'],
    });
  });
});
