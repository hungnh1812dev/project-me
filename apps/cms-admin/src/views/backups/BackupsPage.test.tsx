import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { Role } from '@features/access/api/Access.api';
import type { CurrentUser } from '@features/auth/session/store/Auth.slice';
import type { BackupFile, BackupsList } from '@features/backups/Backups.api';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
  TEST_USER,
} from '@test/RenderApp.fixture';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const { BACKUPS, ROLES } = API_ENDPOINTS;
const copy = EN_TEXT.backups;
const RETRY_WAIT_MS = 4_000;
const RETRY_BACKOFF_MS = 1_500;
const FOCUS_WAIT_MS = 200;

const adminRole: Role = {
  id: 'role_admin',
  slug: 'admin',
  name: 'Admin',
  rank: 80,
  isSystem: true,
  accountCount: 1,
  manageable: true,
  permissions: [],
};
const admin: CurrentUser = { ...TEST_USER, id: 'acc_a', role: 'admin' };

function backup(overrides: Partial<BackupFile> = {}): BackupFile {
  return {
    key: 'postgres/daily/abyss-20261027T020000Z.dump.age',
    kind: 'daily',
    fileName: 'abyss-20261027T020000Z.dump.age',
    createdAt: '2026-10-27T02:00:00.000Z',
    sizeBytes: 193_273_528,
    ...overrides,
  };
}

function listOf(
  rows: BackupFile[],
  meta: Partial<BackupsList['meta']> = {},
): { status: number; data: BackupsList } {
  return {
    status: 200,
    data: {
      data: rows,
      meta: {
        count: rows.length,
        totalBytes: rows.reduce((sum, row) => sum + row.sizeBytes, 0),
        latestAt: rows[0]?.createdAt ?? null,
        isStale: false,
        ...meta,
      },
    },
  };
}

function manyBackups(count: number): BackupFile[] {
  return Array.from({ length: count }, (_, index) =>
    backup({
      key: `postgres/daily/abyss-${index}.dump.age`,
      fileName: `abyss-${index}.dump.age`,
      createdAt: new Date(Date.UTC(2026, 9, 27 - index, 2)).toISOString(),
    }),
  );
}

const bodyRowCount = (table: HTMLElement) => within(table).getAllByRole('row').length - 1;

async function open(
  user: CurrentUser,
  handlers: Record<string, FakeHandler> = {},
  route: string = APP_ROUTES.BACKUPS,
) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: user }),
    [`GET ${ROLES.LIST}`]: () => ({
      status: 200,
      data: { data: [adminRole] },
    }),
    ...handlers,
  });
  await services.session.restore();
  renderApp(services, route);
  return { api };
}

const notConfigured: FakeHandler = () => ({
  status: 404,
  data: { errorCode: 'BACKUPS_NOT_CONFIGURED' },
});

describe('BackupsPage', () => {
  it('loads once when the page opens, with a loading state, and Refresh loads again', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${BACKUPS.LIST}`]: () => listOf([backup()]),
    });
    expect(await screen.findByText(copy.loading)).toBeVisible();
    await screen.findByRole('table', { name: copy.tableLabel });
    expect(api.callsTo(`GET ${BACKUPS.LIST}`)).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: copy.check.refresh }));
    await vi.waitFor(() => expect(api.callsTo(`GET ${BACKUPS.LIST}`)).toHaveLength(2));
  });

  it('loads again when the page is opened a second time', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${BACKUPS.LIST}`]: () => listOf([backup()]),
    });
    await screen.findByRole('table', { name: copy.tableLabel });
    await userEvent.click(await screen.findByRole('link', { name: EN_TEXT.access.nav.roles }));
    await screen.findByRole('link', { name: EN_TEXT.access.nav.backups });
    await userEvent.click(screen.getByRole('link', { name: EN_TEXT.access.nav.backups }));
    await screen.findByRole('table', { name: copy.tableLabel });
    await vi.waitFor(() => expect(api.callsTo(`GET ${BACKUPS.LIST}`)).toHaveLength(2));
  });

  it('sends no request when the window gets focus', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${BACKUPS.LIST}`]: () => listOf([backup()]),
    });
    await screen.findByRole('table', { name: copy.tableLabel });
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve, FOCUS_WAIT_MS));
    expect(api.callsTo(`GET ${BACKUPS.LIST}`)).toHaveLength(1);
  });

  it('lists backups newest first with size and the stale banner', async () => {
    await open(TEST_USER, {
      [`GET ${BACKUPS.LIST}`]: () =>
        listOf(
          [
            backup(),
            backup({
              key: 'postgres/monthly/abyss-20261001T020000Z.dump.age',
              kind: 'monthly',
              fileName: 'abyss-20261001T020000Z.dump.age',
              createdAt: '2026-10-01T02:00:00.000Z',
              sizeBytes: 512,
            }),
          ],
          { isStale: true },
        ),
    });
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText('Daily')).toBeVisible();
    expect(within(rows[0] as HTMLElement).getByText('184.3 MiB')).toBeVisible();
    expect(within(rows[1] as HTMLElement).getByText('Monthly')).toBeVisible();
    expect(within(rows[1] as HTMLElement).getByText('512 B')).toBeVisible();
    expect(screen.getByText(copy.stale)).toBeVisible();
    expect(screen.getByText(copy.encryptedNote)).toBeVisible();
    expect(screen.getByText(/^2 backups/)).toBeVisible();
    expect(within(table).getAllByRole('time')[0]?.getAttribute('title')).toBe(
      copy.utc('2026-10-27 02:00'),
    );
  });

  it('shows no stale banner when the newest daily backup is fresh', async () => {
    await open(TEST_USER, {
      [`GET ${BACKUPS.LIST}`]: () => listOf([backup()]),
    });
    await screen.findByRole('table', { name: copy.tableLabel });
    expect(screen.queryByText(copy.stale)).toBeNull();
  });

  it('shows an empty state', async () => {
    await open(TEST_USER, {
      [`GET ${BACKUPS.LIST}`]: () => listOf([]),
    });
    expect(await screen.findByText(copy.empty)).toBeVisible();
  });

  it('shows the not-configured state without an error alert', async () => {
    await open(TEST_USER, { [`GET ${BACKUPS.LIST}`]: notConfigured });
    expect(await screen.findByText(copy.notConfigured.title)).toBeVisible();
    expect(screen.queryByText(copy.loadFailed)).toBeNull();
  });

  it('shows a retryable error when the list fails', async () => {
    await open(TEST_USER, {
      [`GET ${BACKUPS.LIST}`]: () => ({ status: 500, data: {} }),
    });
    // A 5xx is retried once (one second back-off) before the error shows.
    expect(await screen.findByText(copy.loadFailed, {}, { timeout: RETRY_WAIT_MS })).toBeVisible();
    const retry = screen.getByRole('button', { name: EN_TEXT.common.retry });
    expect(retry).toBeVisible();
    expect(retry.closest('[data-slot="card"]')).not.toBeNull();
  });

  it('shows a rate-limit message with retry on a 429, without a second request', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${BACKUPS.LIST}`]: () => ({
        status: 429,
        data: { errorCode: 'TOO_MANY_REQUESTS' },
        headers: { 'retry-after': '16' },
      }),
    });
    expect(await screen.findByText(copy.rateLimited)).toBeVisible();
    expect(screen.queryByText(copy.loadFailed)).toBeNull();
    expect(screen.getByRole('button', { name: EN_TEXT.common.retry })).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, RETRY_BACKOFF_MS));
    expect(api.callsTo(`GET ${BACKUPS.LIST}`)).toHaveLength(1);
  });

  it('shows the forbidden state to a non-owner without a request', async () => {
    const { api } = await open(admin, {
      [`GET ${BACKUPS.LIST}`]: () => listOf([backup()]),
    });
    expect(await screen.findByText(copy.forbidden)).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
    expect(api.callsTo(`GET ${BACKUPS.LIST}`)).toHaveLength(0);
  });
});

describe('BackupsPage paging (BK-9)', () => {
  it('shows one page with both buttons off for 10 rows', async () => {
    await open(TEST_USER, { [`GET ${BACKUPS.LIST}`]: () => listOf(manyBackups(10)) });
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    expect(bodyRowCount(table)).toBe(10);
    expect(screen.getByText(EN_TEXT.common.pagination.range(1, 10, 10))).toBeVisible();
    expect(screen.getByRole('button', { name: EN_TEXT.common.pagination.previous })).toBeDisabled();
    expect(screen.getByRole('button', { name: EN_TEXT.common.pagination.next })).toBeDisabled();
  });

  it('shows no pagination for an empty list', async () => {
    await open(TEST_USER, { [`GET ${BACKUPS.LIST}`]: () => listOf([]) });
    await screen.findByText(copy.empty);
    expect(screen.queryByRole('navigation', { name: copy.pagination.label })).toBeNull();
  });

  it('cuts 11 rows into 10 and 1 and keeps the summary on the whole list', async () => {
    await open(TEST_USER, { [`GET ${BACKUPS.LIST}`]: () => listOf(manyBackups(11)) });
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    expect(bodyRowCount(table)).toBe(10);
    expect(screen.getByText(EN_TEXT.common.pagination.range(1, 10, 11))).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    expect(bodyRowCount(table)).toBe(1);
    expect(screen.getByText(EN_TEXT.common.pagination.range(11, 11, 11))).toBeVisible();
    expect(screen.getByRole('button', { name: EN_TEXT.common.pagination.next })).toBeDisabled();
    expect(screen.getByText(/^11 backups/)).toBeVisible();
    expect(screen.getByText(copy.encryptedNote)).toBeVisible();
  });

  it('pages 23 rows as 10, 10 and 3', async () => {
    await open(TEST_USER, { [`GET ${BACKUPS.LIST}`]: () => listOf(manyBackups(23)) });
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    expect(screen.getByText(EN_TEXT.common.pagination.range(11, 20, 23))).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    expect(bodyRowCount(table)).toBe(3);
    expect(screen.getByText(EN_TEXT.common.pagination.range(21, 23, 23))).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.previous }));
    expect(screen.getByText(EN_TEXT.common.pagination.range(11, 20, 23))).toBeVisible();
  });

  it('shows the last page when a refresh leaves the current page past the end', async () => {
    let rows = manyBackups(23);
    const { api } = await open(TEST_USER, { [`GET ${BACKUPS.LIST}`]: () => listOf(rows) });
    await screen.findByRole('table', { name: copy.tableLabel });
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    expect(screen.getByText(EN_TEXT.common.pagination.range(21, 23, 23))).toBeVisible();
    rows = manyBackups(12);
    await userEvent.click(screen.getByRole('button', { name: copy.check.refresh }));
    await vi.waitFor(() => expect(api.callsTo(`GET ${BACKUPS.LIST}`)).toHaveLength(2));
    expect(await screen.findByText(EN_TEXT.common.pagination.range(11, 12, 12))).toBeVisible();
  });

  it('shows rows per page, cuts the list by the chosen size and sends no request', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${BACKUPS.LIST}`]: () => listOf(manyBackups(23)),
    });
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    await userEvent.selectOptions(
      screen.getAllByLabelText(EN_TEXT.common.pagination.rowsPerPage)[0]!,
      '20',
    );
    expect(bodyRowCount(table)).toBe(20);
    expect(screen.getByText(EN_TEXT.common.pagination.range(1, 20, 23))).toBeVisible();
    expect(api.callsTo(`GET ${BACKUPS.LIST}`)).toHaveLength(1);
  });

  it('keeps the page on a refresh when it still exists', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${BACKUPS.LIST}`]: () => listOf(manyBackups(23)),
    });
    await screen.findByRole('table', { name: copy.tableLabel });
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    await userEvent.click(screen.getByRole('button', { name: copy.check.refresh }));
    await vi.waitFor(() => expect(api.callsTo(`GET ${BACKUPS.LIST}`)).toHaveLength(2));
    expect(screen.getByText(EN_TEXT.common.pagination.range(11, 20, 23))).toBeVisible();
  });
});

describe('Backups nav item', () => {
  it('shows for the owner without any request', async () => {
    const { api } = await open(TEST_USER, {}, APP_ROUTES.HOME);
    expect(await screen.findByRole('link', { name: EN_TEXT.access.nav.backups })).toHaveAttribute(
      'href',
      APP_ROUTES.BACKUPS,
    );
    expect(api.callsTo(`GET ${BACKUPS.LIST}`)).toHaveLength(0);
  });

  it('is hidden for an admin', async () => {
    await open(admin, {}, APP_ROUTES.HOME);
    await screen.findByRole('navigation', { name: EN_TEXT.access.nav.label });
    expect(screen.queryByRole('link', { name: EN_TEXT.access.nav.backups })).toBeNull();
  });
});

describe('BackupsPage for a reviewer', () => {
  it('pages the reduced list ten at a time', async () => {
    const { services } = createTestServices({
      ...reviewerPassHandlers(['backups']),
      [`GET ${BACKUPS.LIST}`]: () => ({
        status: 200,
        data: {
          data: manyBackups(11).map(({ kind, createdAt, sizeBytes }) => ({
            kind,
            createdAt,
            sizeBytes,
          })),
          meta: { count: 11 },
        },
      }),
    });
    startReviewerSession(services, ['backups']);
    renderApp(services, APP_ROUTES.BACKUPS);
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    expect(bodyRowCount(table)).toBe(10);
    expect(screen.getByText(EN_TEXT.common.pagination.range(1, 10, 11))).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    expect(bodyRowCount(table)).toBe(1);
  });

  it('lists kind, date and size only, with no download and no totals', async () => {
    const { services } = createTestServices({
      ...reviewerPassHandlers(['backups']),
      [`GET ${BACKUPS.LIST}`]: () => ({
        status: 200,
        data: {
          data: [{ kind: 'daily', createdAt: '2026-10-27T02:00:00.000Z', sizeBytes: 193_273_528 }],
          meta: { count: 1 },
        },
      }),
    });
    startReviewerSession(services, ['backups']);
    renderApp(services, APP_ROUTES.BACKUPS);

    const table = await screen.findByRole('table', { name: copy.tableLabel });
    expect(within(table).getByText(copy.kind.daily)).toBeInTheDocument();
    expect(within(table).getByText('184.3 MiB')).toBeInTheDocument();
    expect(within(table).queryByRole('button')).not.toBeInTheDocument();
    expect(
      within(table).queryByRole('columnheader', { name: copy.columns.actions }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(copy.summary.count(1))).toBeVisible();
    expect(screen.queryByText(copy.stale)).not.toBeInTheDocument();
  });

  it('shows the forbidden note when the pass does not name backups', async () => {
    const { services } = createTestServices(reviewerPassHandlers(['media']));
    startReviewerSession(services, ['media']);
    renderApp(services, APP_ROUTES.BACKUPS);
    expect(await screen.findByText(copy.forbidden)).toBeVisible();
  });
});
