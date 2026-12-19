import { readFileSync } from 'node:fs';

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosResponse } from 'axios';

import { clientApi } from '@/apis/client/Api.client';
import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { BFF_ENDPOINTS } from '@/config/http/Api.endpoints';
import { useWebSession } from '@/features/session';
import { bffError, fakeApi, TEST_USER, Wrapper } from '@/features/session/Session.fixture';
import type { AuthApi } from '@/features/session/sign-in/Auth.api';

import { PageCvClient, type PageCvClientProps } from './PageCv.client';
import type { PageCvA, PageCvData } from './PageCv.graphql';

const refresh = vi.fn<() => void>();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const TEXT = PAGE_CV_MOCK.cvCommonText.text;
const DOCUMENT_ID = '3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34';

const cvOf = (name: string | null, overrides: Partial<PageCvA> = {}): PageCvA => ({
  documentId: 'c1',
  name,
  position: 'Platform engineer',
  summary: null,
  skills: null,
  experiences: null,
  projects: null,
  educations: null,
  languages: null,
  references: null,
  _maskedFields: [],
  ...overrides,
});

const SERVER_DATA: PageCvData = { pageCvA: cvOf('Mai Server'), cvProfile: null };

/** The BFF answers this data to the owner's read. */
const answerWith = (data: PageCvData) =>
  vi.spyOn(clientApi, 'get').mockResolvedValue({ status: 200, data } as AxiosResponse);

const signedInApi = () =>
  fakeApi({ readSession: vi.fn<AuthApi['readSession']>().mockResolvedValue(TEST_USER) });

function SignOutButton() {
  const { signOut } = useWebSession();
  return <button onClick={() => void signOut()}>sign out</button>;
}

afterEach(() => {
  vi.restoreAllMocks();
  refresh.mockClear();
});

describe('PageCvClient', () => {
  it('reads the CV through the BFF and renders it', async () => {
    const get = answerWith(SERVER_DATA);
    render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} notFoundText={null} />
      </Wrapper>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mai Server' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Platform engineer')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(BFF_ENDPOINTS.CV(DOCUMENT_ID));
  });

  it('renders no h1 when the CV has no name', async () => {
    answerWith({ pageCvA: cvOf(null), cvProfile: null });
    render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} notFoundText={null} />
      </Wrapper>,
    );
    expect(await screen.findByText('Platform engineer')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('renders the sections and the contact card', async () => {
    answerWith({
      pageCvA: cvOf('Mai Server', {
        summary: '<p>Hi there</p>',
        projects: [
          {
            name: 'Billing core',
            teamSize: null,
            role: null,
            liveLink: null,
            repositoryLink: null,
            techStack: null,
            responsibilities: null,
          },
        ],
        skills: [{ skill: 'TypeScript', level: 'Proficient' }],
        languages: [{ language: 'English', level: 'Fluent' }],
        references: [{ name: 'Mr. Ref', role: 'Lead', phone: '0900' }],
      }),
      cvProfile: PAGE_CV_MOCK.cvProfile,
    });
    render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} notFoundText={null} />
      </Wrapper>,
    );
    expect(
      await screen.findByRole('link', { name: PAGE_CV_MOCK.cvProfile.email }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([TEXT.summary, TEXT.projects, TEXT.skills, TEXT.languages, TEXT.reference]);
    expect(screen.getByText('English')).toBeInTheDocument();
    expect(screen.getByText('0900')).toBeInTheDocument();
  });

  it('renders the CV with no section title when the labels are null', async () => {
    answerWith({
      pageCvA: cvOf('Mai Server', { summary: '<p>Hi there</p>' }),
      cvProfile: PAGE_CV_MOCK.cvProfile,
    });
    render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={null} notFoundText={null} />
      </Wrapper>,
    );
    expect(await screen.findByText('Hi there')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Mai Server' })).toBeInTheDocument();
  });

  it('shows an empty busy output while the read loads', async () => {
    vi.spyOn(clientApi, 'get').mockReturnValue(new Promise(() => undefined));
    render(
      <Wrapper api={signedInApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} notFoundText={null} />
      </Wrapper>,
    );
    const output = await screen.findByRole('status');
    expect(output).toHaveAttribute('aria-busy', 'true');
    expect(output).toBeEmptyDOMElement();
  });

  it('shows the not-found message inside the page on BFF_NOT_FOUND', async () => {
    vi.spyOn(clientApi, 'get').mockRejectedValue(bffError(404, { errorCode: 'BFF_NOT_FOUND' }));
    const { container } = render(
      <Wrapper api={signedInApi()}>
        <PageCvClient
          documentId={DOCUMENT_ID}
          text={TEXT}
          notFoundText={{ title: 'Nothing here', description: 'Ask the owner for a new link.' }}
        />
      </Wrapper>,
    );
    expect(await screen.findByRole('heading', { name: 'Nothing here' })).toBeInTheDocument();
    expect(screen.getByText('Ask the owner for a new link.')).toBeInTheDocument();
    expect(container.querySelector('article')).toBeNull();
  });

  it('shows the last-resort not-found message when its text did not load', async () => {
    vi.spyOn(clientApi, 'get').mockRejectedValue(bffError(404, { errorCode: 'BFF_NOT_FOUND' }));
    render(
      <Wrapper api={signedInApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} notFoundText={null} />
      </Wrapper>,
    );
    expect(
      await screen.findByRole('heading', { name: LAST_RESORT_TEXT.notFoundTitle }),
    ).toBeInTheDocument();
  });

  it('shows the no-CV-live text on any other failure, with no CV data', async () => {
    vi.spyOn(clientApi, 'get').mockRejectedValue(
      bffError(502, { errorCode: 'BFF_UPSTREAM_FAILED' }),
    );
    const { container } = render(
      <Wrapper api={signedInApi()}>
        <PageCvClient
          documentId={DOCUMENT_ID}
          text={{ ...TEXT, noCvText: '<p>Back soon</p>' }}
          notFoundText={null}
        />
      </Wrapper>,
    );
    expect(await screen.findByText('Back soon')).toBeInTheDocument();
    expect(container.querySelector('article')).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('shows the last-resort no-CV-live text when the labels did not load', async () => {
    vi.spyOn(clientApi, 'get').mockRejectedValue(new Error('boom'));
    render(
      <Wrapper api={signedInApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={null} notFoundText={null} />
      </Wrapper>,
    );
    expect(await screen.findByText(LAST_RESORT_TEXT.noCvLive)).toBeInTheDocument();
  });

  it('keeps loading and asks for a new render when the session ended', async () => {
    const get = vi
      .spyOn(clientApi, 'get')
      .mockRejectedValue(bffError(401, { errorCode: 'BFF_SESSION_REQUIRED' }));
    render(
      <Wrapper api={signedInApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} notFoundText={null} />
      </Wrapper>,
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(get).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });

  it('sets the document title to name - position once the CV has loaded', async () => {
    answerWith(SERVER_DATA);
    render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} notFoundText={null} />
      </Wrapper>,
    );
    await screen.findByRole('heading', { name: 'Mai Server' });
    expect(document.title).toBe('Mai Server - Platform engineer');
  });

  it('drops the CV from the screen after sign-out', async () => {
    answerWith(SERVER_DATA);
    render(
      <Wrapper api={signedInApi()}>
        <SignOutButton />
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} notFoundText={null} />
      </Wrapper>,
    );
    await screen.findByRole('heading', { name: 'Mai Server' });
    vi.spyOn(clientApi, 'get').mockRejectedValue(
      bffError(401, { errorCode: 'BFF_SESSION_REQUIRED' }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'sign out' }));

    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Mai Server' })).not.toBeInTheDocument(),
    );
  });

  it('leaves a masked value out, never raw', async () => {
    answerWith({
      pageCvA: cvOf('Mai Server', { summary: '***', _maskedFields: ['summary'] }),
      cvProfile: null,
    });
    const { container } = render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={null} notFoundText={null} />
      </Wrapper>,
    );
    expect(await screen.findByRole('heading', { name: 'Mai Server' })).toBeInTheDocument();
    expect(container).not.toHaveTextContent('***');
  });

  describe('print button', () => {
    const renderCv = (text: PageCvClientProps['text']) => {
      answerWith(SERVER_DATA);
      return render(
        <Wrapper api={fakeApi()}>
          <PageCvClient documentId={DOCUMENT_ID} text={text} notFoundText={null} />
        </Wrapper>,
      );
    };

    it('prints once on a press, with no further request, and is hidden in print', async () => {
      const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
      const get = answerWith(SERVER_DATA);
      renderCv(TEXT);

      const button = await screen.findByRole('button', { name: TEXT.print });
      const readsBeforePress = get.mock.calls.length;
      expect(button).toHaveClass('print:hidden');
      await userEvent.click(button);

      expect(print).toHaveBeenCalledTimes(1);
      expect(get).toHaveBeenCalledTimes(readsBeforePress);
    });

    it.each([
      ['a null text', null],
      ['a null label', { ...TEXT, print: null }],
      ['a blank label', { ...TEXT, print: '   ' }],
    ])('shows no button for %s', async (_name, text) => {
      renderCv(text);
      await screen.findByRole('heading', { level: 1 });
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('shows no button while the read is pending', async () => {
      vi.spyOn(clientApi, 'get').mockReturnValue(new Promise(() => undefined));
      render(
        <Wrapper api={signedInApi()}>
          <PageCvClient documentId={DOCUMENT_ID} text={TEXT} notFoundText={null} />
        </Wrapper>,
      );
      await screen.findByRole('status');
      expect(screen.queryByRole('button', { name: TEXT.print })).not.toBeInTheDocument();
    });
  });

  describe('print margins', () => {
    it('pins the header band and content wrapper margins to the print tokens', async () => {
      answerWith(SERVER_DATA);
      render(
        <Wrapper api={fakeApi()}>
          <PageCvClient documentId={DOCUMENT_ID} text={TEXT} notFoundText={null} />
        </Wrapper>,
      );
      const header = (await screen.findByRole('heading', { level: 1 })).closest('header');
      expect(header).toHaveClass('print:px-cv-page');
      expect(header?.nextElementSibling).toHaveClass('print:px-cv-page', 'print:py-cv-page-y');

      const css = readFileSync('src/assets/styles/app.css', 'utf8');
      expect(css).toMatch(/--spacing-cv-page:\s*8mm;/);
      expect(css).toMatch(/--spacing-cv-page-y:\s*10mm;/);
    });
  });
});
