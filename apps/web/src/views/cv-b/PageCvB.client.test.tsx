import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosResponse } from 'axios';

import { clientApi } from '@/apis/client/Api.client';
import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';
import { BFF_ENDPOINTS } from '@/configs/Api.endpoints';
import { LAST_RESORT_TEXT } from '@/configs/LastResort.constants';
import type { AuthApi } from '@/features/session/Auth.api';
import { bffError, fakeApi, TEST_USER, Wrapper } from '@/features/session/Session.fixture';

import { PageCvBClient } from './PageCvB.client';
import type { PageCvBData } from './PageCvB.graphql';

const refresh = vi.fn<() => void>();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const TEXT = PAGE_CV_MOCK.cvCommonText;
const DOCUMENT_ID = '3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34';
const DATA: PageCvBData = {
  pageCvB: { ...PAGE_CV_B_MOCK.pageCvB, name: 'Mai Server', headline: 'Platform engineer' },
  profile: null,
};
const WITH_PHOTO: PageCvBData = {
  ...DATA,
  profile: {
    name: 'Mai Server',
    address: null,
    phone: null,
    email: null,
    linkedin: null,
    github: null,
    avatar: { url: 'https://res.cloudinary.com/x/a.jpg', alt: null },
    _maskedFields: [],
  },
};

const answerWith = (data: PageCvBData) =>
  vi.spyOn(clientApi, 'get').mockResolvedValue({ status: 200, data } as AxiosResponse);

const signedInApi = () =>
  fakeApi({ readSession: vi.fn<AuthApi['readSession']>().mockResolvedValue(TEST_USER) });

const renderPage = (text: typeof TEXT | null = TEXT, api = fakeApi()) =>
  render(
    <Wrapper api={api}>
      <PageCvBClient documentId={DOCUMENT_ID} text={text} notFoundText={null} />
    </Wrapper>,
  );

afterEach(() => {
  vi.restoreAllMocks();
  refresh.mockClear();
});

describe('PageCvBClient', () => {
  it('shows work experience, education and languages after the skills, with the sheet print padding', async () => {
    answerWith(DATA);
    const { container } = renderPage();
    const headings = (await screen.findAllByRole('heading', { level: 2 })).map(
      (heading) => heading.textContent,
    );
    expect(headings.slice(-4)).toEqual([
      TEXT.skills,
      TEXT.experiences,
      TEXT.educations,
      TEXT.languages,
    ]);
    expect(container.querySelector('header')?.parentElement).toHaveClass(
      'print:px-cv-page',
      'print:py-cv-page-y',
      'print:[box-decoration-break:clone]',
      '[print-color-adjust:exact]',
      'print:mx-0',
      'print:max-w-none',
      'print:rounded-none',
      'print:shadow-none',
      'print:filter-none',
    );
  });

  it('keeps the print classes and drops the filter in print with black and white pressed', async () => {
    answerWith(DATA);
    const { container } = renderPage();
    await userEvent.click(await screen.findByRole('button', { name: TEXT.blackAndWhite ?? '' }));
    const sheet = container.querySelector('header')?.parentElement;
    expect(sheet).toHaveClass('grayscale', 'print:filter-none', '[print-color-adjust:exact]');
  });

  it('reads the CV-B through its own BFF endpoint', async () => {
    const get = answerWith(DATA);
    renderPage();
    await screen.findByRole('button', { name: TEXT.print ?? '' });
    expect(get).toHaveBeenCalledWith(BFF_ENDPOINTS.CV_B(DOCUMENT_ID));
  });

  it('sets the document title to name - headline once the CV-B has loaded', async () => {
    answerWith(DATA);
    renderPage();
    await screen.findByRole('button', { name: TEXT.print ?? '' });
    expect(document.title).toBe('Mai Server - Platform engineer');
  });

  it('shows an empty busy output while the read loads', async () => {
    vi.spyOn(clientApi, 'get').mockReturnValue(new Promise(() => undefined));
    renderPage(TEXT, signedInApi());
    expect(await screen.findByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the last-resort not-found message on BFF_NOT_FOUND, with no CV data', async () => {
    vi.spyOn(clientApi, 'get').mockRejectedValue(bffError(404, { errorCode: 'BFF_NOT_FOUND' }));
    const { container } = renderPage(TEXT, signedInApi());
    expect(
      await screen.findByRole('heading', { name: LAST_RESORT_TEXT.notFoundTitle }),
    ).toBeInTheDocument();
    expect(container).not.toHaveTextContent('Mai Server');
  });

  it('shows the no-CV-live text on any other failure', async () => {
    vi.spyOn(clientApi, 'get').mockRejectedValue(bffError(500, { errorCode: 'BFF_UPSTREAM' }));
    renderPage();
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps loading and asks for a new render when the session ended', async () => {
    vi.spyOn(clientApi, 'get').mockRejectedValue(
      bffError(401, { errorCode: 'BFF_SESSION_REQUIRED' }),
    );
    renderPage(TEXT, signedInApi());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });

  describe('toolbar', () => {
    const sheetOf = (container: HTMLElement) => container.querySelector('header')?.parentElement;

    it('starts from showAvatar, a light header and colour', async () => {
      answerWith({ ...WITH_PHOTO, pageCvB: { ...WITH_PHOTO.pageCvB, showAvatar: true } });
      const { container } = renderPage();
      expect(await screen.findByRole('img', { name: 'Mai Server' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: TEXT.photo ?? '' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getByRole('button', { name: TEXT.darkHeader ?? '' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      expect(sheetOf(container)).not.toHaveClass('grayscale');
    });

    it('starts without the photo when showAvatar is off', async () => {
      answerWith({ ...WITH_PHOTO, pageCvB: { ...WITH_PHOTO.pageCvB, showAvatar: false } });
      renderPage();
      expect(await screen.findByRole('button', { name: TEXT.photo ?? '' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });

    it('changes the photo, the header and the sheet filter and writes nothing to storage', async () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      answerWith({ ...WITH_PHOTO, pageCvB: { ...WITH_PHOTO.pageCvB, showAvatar: true } });
      const { container } = renderPage();
      await userEvent.click(await screen.findByRole('button', { name: TEXT.photo ?? '' }));
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: TEXT.darkHeader ?? '' }));
      expect(container.querySelector('header')).toHaveClass('bg-cv-b-header-dark');
      await userEvent.click(screen.getByRole('button', { name: TEXT.blackAndWhite ?? '' }));
      expect(sheetOf(container)).toHaveClass('grayscale', 'print:filter-none');
      expect(container.querySelector('.print\\:hidden')).not.toHaveClass('grayscale');
      expect(setItem).not.toHaveBeenCalled();
      expect(document.cookie).toBe('');
    });

    it('has no photo control when the profile has no photo', async () => {
      answerWith(DATA);
      renderPage();
      await screen.findByRole('button', { name: TEXT.print ?? '' });
      expect(screen.queryByRole('button', { name: TEXT.photo ?? '' })).not.toBeInTheDocument();
    });
  });

  describe('print button', () => {
    it('prints once on a press and is hidden in print', async () => {
      const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
      answerWith(DATA);
      renderPage();
      const button = await screen.findByRole('button', { name: TEXT.print ?? '' });
      expect(button).toHaveClass('print:hidden');
      await userEvent.click(button);
      expect(print).toHaveBeenCalledTimes(1);
    });

    it('shows no button when the label did not load', async () => {
      answerWith(DATA);
      renderPage(null);
      await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });
});
