import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosResponse } from 'axios';

import { clientApi } from '@/apis/client/Api.client';
import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { BFF_ENDPOINTS } from '@/configs/Api.endpoints';
import { useWebSession } from '@/features/session';
import type { AuthApi } from '@/features/session/Auth.api';
import { fakeApi, TEST_USER, Wrapper } from '@/features/session/Session.fixture';

import { PageCvClient, type PageCvClientProps } from './PageCv.client';
import type { PageCvA, PageCvData } from './PageCv.graphql';

const TEXT = PAGE_CV_MOCK.cvCommonText;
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

const SERVER_DATA: PageCvData = { pageCvA: cvOf('Mai Server'), profile: null };

/** The BFF answers this data to the owner's read. */
const answerWith = (data: PageCvData) =>
  vi.spyOn(clientApi, 'get').mockResolvedValue({ status: 200, data } as AxiosResponse);

const signedInApi = () =>
  fakeApi({ readSession: vi.fn<AuthApi['readSession']>().mockResolvedValue(TEST_USER) });

function SignOutButton() {
  const { signOut } = useWebSession();
  return <button onClick={() => void signOut()}>sign out</button>;
}

afterEach(() => vi.restoreAllMocks());

describe('PageCvClient', () => {
  it('reads the CV through the BFF and renders it', async () => {
    const get = answerWith(SERVER_DATA);
    render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} />
      </Wrapper>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mai Server' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Platform engineer')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(BFF_ENDPOINTS.CV(DOCUMENT_ID));
  });

  it('renders no h1 when the CV has no name', async () => {
    answerWith({ pageCvA: cvOf(null), profile: null });
    render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} />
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
      profile: PAGE_CV_MOCK.profile,
    });
    render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} />
      </Wrapper>,
    );
    expect(
      await screen.findByRole('link', { name: PAGE_CV_MOCK.profile.email }),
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
      profile: PAGE_CV_MOCK.profile,
    });
    render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={null} />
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
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} />
      </Wrapper>,
    );
    const output = await screen.findByRole('status');
    expect(output).toHaveAttribute('aria-busy', 'true');
    expect(output).toBeEmptyDOMElement();
  });

  it('shows nothing, no CV data and no alert, when the read fails', async () => {
    const get = vi.spyOn(clientApi, 'get').mockRejectedValue(new Error('404'));
    const { container } = render(
      <Wrapper api={signedInApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} />
      </Wrapper>,
    );
    await waitFor(() => expect(get).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    expect(container.querySelector('article')).toBeNull();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('drops the CV from the screen after sign-out', async () => {
    answerWith(SERVER_DATA);
    render(
      <Wrapper api={signedInApi()}>
        <SignOutButton />
        <PageCvClient documentId={DOCUMENT_ID} text={TEXT} />
      </Wrapper>,
    );
    await screen.findByRole('heading', { name: 'Mai Server' });
    vi.spyOn(clientApi, 'get').mockRejectedValue(new Error('401'));

    await userEvent.click(screen.getByRole('button', { name: 'sign out' }));

    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Mai Server' })).not.toBeInTheDocument(),
    );
  });

  it('leaves a masked value out, never raw', async () => {
    answerWith({
      pageCvA: cvOf('Mai Server', { summary: '***', _maskedFields: ['summary'] }),
      profile: null,
    });
    const { container } = render(
      <Wrapper api={fakeApi()}>
        <PageCvClient documentId={DOCUMENT_ID} text={null} />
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
          <PageCvClient documentId={DOCUMENT_ID} text={text} />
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
          <PageCvClient documentId={DOCUMENT_ID} text={TEXT} />
        </Wrapper>,
      );
      await screen.findByRole('status');
      expect(screen.queryByRole('button', { name: TEXT.print })).not.toBeInTheDocument();
    });
  });
});
