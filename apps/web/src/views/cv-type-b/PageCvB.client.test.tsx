import { readFileSync } from 'node:fs';

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosResponse } from 'axios';

import { clientApi } from '@/apis/client/Api.client';
import { CV_COMMON_TEXT_MOCK } from '@/apis/server/graphql/mocks/CvCommonText.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';
import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { BFF_ENDPOINTS } from '@/config/http/Api.endpoints';
import { bffError, fakeApi, TEST_USER, Wrapper } from '@/features/session/Session.fixture';
import type { AuthApi } from '@/features/session/sign-in/Auth.api';

import { PageCvBClient } from './PageCvB.client';
import type { PageCvBData } from './PageCvB.graphql';

const refresh = vi.fn<() => void>();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const TEXT = CV_COMMON_TEXT_MOCK.cvCommonText.text;
const DOCUMENT_ID = '3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34';
const DATA: PageCvBData = {
  pageCvB: { ...PAGE_CV_B_MOCK.pageCvB, name: 'Mai Server', position: 'Platform engineer' },
  cvProfile: null,
};
const WITH_PHOTO: PageCvBData = {
  ...DATA,
  cvProfile: {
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
  it('shows the sections in the order of PS-9, with the sheet print padding', async () => {
    answerWith(DATA);
    const { container } = renderPage();
    const headings = (await screen.findAllByRole('heading', { level: 2 })).map(
      (heading) => heading.textContent,
    );
    expect(headings.slice(-5)).toEqual([
      TEXT.skills,
      TEXT.experiences,
      TEXT.featuredProject,
      TEXT.educations,
      TEXT.languages,
    ]);
    expect(container.querySelector('header')?.parentElement).toHaveClass(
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
    await userEvent.click(await screen.findByRole('button', { name: TEXT.printColor ?? '' }));
    const sheet = container.querySelector('header')?.parentElement;
    expect(sheet).toHaveClass('grayscale', 'print:filter-none', '[print-color-adjust:exact]');
  });

  it('reads the CV-B through its own BFF endpoint', async () => {
    const get = answerWith(DATA);
    renderPage();
    await screen.findByRole('button', { name: TEXT.print ?? '' });
    expect(get).toHaveBeenCalledWith(BFF_ENDPOINTS.CV_B(DOCUMENT_ID));
  });

  it('sets the document title to name - position once the CV-B has loaded', async () => {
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

    it('starts with the photo on, a dark header and colour', async () => {
      answerWith({ ...WITH_PHOTO, pageCvB: { ...WITH_PHOTO.pageCvB } });
      const { container } = renderPage();
      expect(await screen.findByRole('img', { name: 'Mai Server' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: TEXT.showAvatar ?? '' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getByRole('button', { name: TEXT.headerStyle ?? '' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(container.querySelector('header')).toHaveClass('bg-cv-b-header-dark');
      expect(sheetOf(container)).not.toHaveClass('grayscale');
    });

    it('changes the photo, the header and the sheet filter and writes nothing to storage', async () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      answerWith({ ...WITH_PHOTO, pageCvB: { ...WITH_PHOTO.pageCvB } });
      const { container } = renderPage();
      await userEvent.click(await screen.findByRole('button', { name: TEXT.showAvatar ?? '' }));
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: TEXT.headerStyle ?? '' }));
      expect(container.querySelector('header')).not.toHaveClass('bg-cv-b-header-dark');
      await userEvent.click(screen.getByRole('button', { name: TEXT.printColor ?? '' }));
      expect(sheetOf(container)).toHaveClass('grayscale', 'print:filter-none');
      expect(container.querySelector('.print\\:hidden')).not.toHaveClass('grayscale');
      expect(setItem).not.toHaveBeenCalled();
      expect(document.cookie).toBe('');
    });

    it('moves the featured project above the work experience and back', async () => {
      answerWith(DATA);
      renderPage();
      const order = await screen.findByRole('button', { name: TEXT.featuredProjectFirst ?? '' });
      const titles = () =>
        screen
          .getAllByRole('heading', { level: 2 })
          .map((heading) => heading.textContent)
          .filter((title) => title === TEXT.experiences || title === TEXT.featuredProject);
      expect(order).toHaveAttribute('aria-pressed', 'false');
      expect(titles()).toEqual([TEXT.experiences, TEXT.featuredProject]);
      await userEvent.click(order);
      expect(order).toHaveAttribute('aria-pressed', 'true');
      expect(titles()).toEqual([TEXT.featuredProject, TEXT.experiences]);
      await userEvent.click(order);
      expect(titles()).toEqual([TEXT.experiences, TEXT.featuredProject]);
    });

    it('has no photo control when the profile has no photo', async () => {
      answerWith(DATA);
      renderPage();
      await screen.findByRole('button', { name: TEXT.print ?? '' });
      expect(screen.queryByRole('button', { name: TEXT.showAvatar ?? '' })).not.toBeInTheDocument();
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

  describe('print setup', () => {
    const sheetOf = (container: HTMLElement) => container.querySelector('header')?.parentElement;

    it('wraps the sections in one layout-only print table with repeating spacers', async () => {
      answerWith(DATA);
      const { container } = renderPage();
      await screen.findAllByRole('heading', { level: 2 });
      const sheet = sheetOf(container);
      const tables = sheet?.querySelectorAll('table') ?? [];
      expect(tables).toHaveLength(1);
      const table = tables[0];
      if (!table) throw new Error('the print table is missing');
      expect(table).toHaveClass('print:-mt-cv-b-page-y');
      expect(table).toHaveAttribute('role', 'presentation');
      const thead = table.querySelector('thead');
      const tfoot = table.querySelector('tfoot');
      expect(thead).toHaveClass('hidden', 'print:table-header-group');
      expect(tfoot).toHaveClass('hidden', 'print:table-footer-group');
      for (const spacer of [thead, tfoot].map((part) => part?.querySelectorAll('td'))) {
        expect(spacer).toHaveLength(1);
        expect(spacer?.[0]).toHaveClass('h-cv-b-page-y');
        expect(spacer?.[0]).toHaveAttribute('aria-hidden', 'true');
        expect(spacer?.[0]).toBeEmptyDOMElement();
      }
      const body = table.querySelector('tbody');
      const headings = [...(body?.querySelectorAll('h2') ?? [])].map((h) => h.textContent);
      expect(headings).toEqual([
        TEXT.summary,
        TEXT.skills,
        TEXT.experiences,
        TEXT.featuredProject,
        TEXT.educations,
        TEXT.languages,
      ]);
      expect(body?.querySelector('div')).toHaveClass('print:px-cv-page');
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });

    it('keeps the print overrides on the sheet', async () => {
      answerWith(DATA);
      const { container } = renderPage();
      await screen.findAllByRole('heading', { level: 2 });
      expect(sheetOf(container)).toHaveClass(
        '[print-color-adjust:exact]',
        'print:mx-0',
        'print:max-w-none',
        'print:[--font-face-body:var(--font-face-print)]',
        'print:[--font-face-display:var(--font-face-print)]',
        'print:[--font-face-mono:var(--font-face-print)]',
        'print:[--leading-relaxed:1.35]',
        'print:[--spacing:0.1875rem]',
      );
    });

    it('defines the page gap tokens the print classes use', () => {
      const css = readFileSync('src/assets/styles/app.css', 'utf8');
      expect(css).toMatch(/--spacing-cv-page:\s*8mm;/);
      expect(css).toMatch(/--spacing-cv-b-page-y:\s*6mm;/);
    });
  });
});
