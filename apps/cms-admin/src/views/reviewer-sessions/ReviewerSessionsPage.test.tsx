import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { Role } from '@features/access/api/Access.api';
import type { CurrentUser } from '@features/auth/session/store/Auth.slice';
import type { ReviewerSession } from '@features/reviewer/Reviewer.api';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
  TEST_USER,
} from '@test/RenderApp.fixture';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const { ROLES, REVIEWER } = API_ENDPOINTS;
const copy = EN_TEXT.reviewer;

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
const roleWith = (slug: string, actions: ('read' | 'update')[]): Role => ({
  ...adminRole,
  id: `role_${slug}`,
  slug,
  permissions: actions.map((action) => ({
    subject: 'reviewer_settings',
    action,
    readableFields: null,
    writableFields: null,
    conditions: null,
  })),
});

function session(overrides: Partial<ReviewerSession> = {}): ReviewerSession {
  return {
    id: 'rev_1',
    note: '<p>Reading the <strong>CV</strong> for a role in Hanoi</p>',
    visitorRole: 'talent-sourcer',
    purposeTags: [],
    notes: null,
    userAgent: 'Mozilla/5.0 (Macintosh)',
    createdAt: '2026-10-22T08:00:00.000Z',
    expiresAt: '2026-10-23T08:00:00.000Z',
    endedAt: null,
    holdsSeat: true,
    ...overrides,
  };
}

const listOf = (rows: ReviewerSession[]) => ({
  status: 200,
  data: {
    data: rows,
    meta: { page: 1, pageSize: 20, total: rows.length, seatsInUse: 2, maxSeats: 5 },
  },
});

async function open(
  user: CurrentUser,
  handlers: Record<string, FakeHandler> = {},
  roles: Role[] = [],
) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: user }),
    [`GET ${ROLES.LIST}`]: () => ({ status: 200, data: { data: roles } }),
    [`GET ${REVIEWER.STATUS}`]: () => ({
      status: 200,
      data: { enabled: true },
    }),
    ...handlers,
  });
  await services.session.restore();
  renderApp(services, APP_ROUTES.REVIEWER_SESSIONS);
  return { api };
}

describe('ReviewerSessionsPage', () => {
  it('shows the note read-only, the seat state and the seats in use', async () => {
    await open(TEST_USER, {
      [`GET ${REVIEWER.SESSIONS}`]: () =>
        listOf([
          session(),
          session({
            id: 'rev_2',
            note: null,
            visitorRole: null,
            endedAt: '2026-10-22T09:00:00.000Z',
            holdsSeat: false,
          }),
        ]),
    });
    const strong = await screen.findByText('CV');
    expect(strong.tagName).toBe('STRONG');
    expect(screen.getByRole('document', { name: copy.noteLabel })).toHaveAttribute(
      'contenteditable',
      'false',
    );
    expect(screen.getByText(copy.seats(2, 5))).toBeInTheDocument();
    expect(screen.getByText(copy.seat.held)).toBeInTheDocument();
    expect(screen.getByText(copy.seat.released)).toBeInTheDocument();
    expect(screen.getByText(copy.stillOpen)).toBeInTheDocument();
    expect(screen.getByText(copy.noNote)).toBeInTheDocument();
    expect(screen.getByText(copy.visitorRoles['talent-sourcer'])).toBeInTheDocument();
    expect(screen.getByText(copy.noVisitorRole)).toBeInTheDocument();
  });

  it('asks for the chosen rows per page and goes back to page 1', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${REVIEWER.SESSIONS}`]: (config) => {
        const { page, pageSize } = config.params as { page: number; pageSize: number };
        return {
          status: 200,
          data: {
            data: [session()],
            meta: { page, pageSize, total: 90, seatsInUse: 2, maxSeats: 5 },
          },
        };
      },
    });
    await screen.findByText('CV');
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    await waitFor(() =>
      expect(api.callsTo(`GET ${REVIEWER.SESSIONS}`).at(-1)?.params).toMatchObject({ page: 2 }),
    );
    await userEvent.selectOptions(
      screen.getByLabelText(EN_TEXT.common.pagination.rowsPerPage),
      '50',
    );
    await waitFor(() =>
      expect(api.callsTo(`GET ${REVIEWER.SESSIONS}`).at(-1)?.params).toMatchObject({
        page: 1,
        pageSize: 50,
      }),
    );
  });

  it('gives each session an anchor the audit log links to', async () => {
    await open(TEST_USER, {
      [`GET ${REVIEWER.SESSIONS}`]: () => listOf([session({ id: 'rev_7' })]),
    });
    await screen.findByText('CV');
    expect(document.getElementById('session-rev_7')).not.toBeNull();
  });

  it('renders a script in a note as nothing and never runs it', async () => {
    await open(TEST_USER, {
      [`GET ${REVIEWER.SESSIONS}`]: () =>
        listOf([session({ note: '<p>safe</p><script>window.noteRan=1</script>' })]),
    });
    await screen.findByText('safe');
    expect(document.querySelector('table script')).toBeNull();
    expect((window as unknown as { noteRan?: number }).noteRan).toBeUndefined();
  });

  it('wraps a long note without a break point', async () => {
    const long = 'x'.repeat(400);
    await open(TEST_USER, {
      [`GET ${REVIEWER.SESSIONS}`]: () => listOf([session({ note: `<p>${long}</p>` })]),
    });
    const text = await screen.findByText(long);
    expect(text.closest('[data-slot="richtext-view"]')).toHaveClass('wrap-anywhere');
  });

  it('shows an old session as plain text, never as markup', async () => {
    const hostile = '<img src=x onerror=alert(1)>hello';
    await open(TEST_USER, {
      [`GET ${REVIEWER.SESSIONS}`]: () =>
        listOf([
          session({
            note: null,
            visitorRole: 'Head of <b>People</b>',
            purposeTags: ['Hiring', 'Networking'],
            notes: hostile,
          }),
        ]),
    });
    expect(await screen.findByText('Head of <b>People</b>')).toBeInTheDocument();
    expect(screen.getByText('Hiring, Networking')).toBeInTheDocument();
    expect(screen.getByText(hostile)).toBeInTheDocument();
    expect(screen.getByText(hostile).querySelector('img')).toBeNull();
  });

  it('shows an empty state', async () => {
    await open(TEST_USER, { [`GET ${REVIEWER.SESSIONS}`]: () => listOf([]) });
    expect(await screen.findByText(copy.empty)).toBeInTheDocument();
  });

  it('shows a retryable error when the list fails', async () => {
    await open(TEST_USER, {
      [`GET ${REVIEWER.SESSIONS}`]: () => ({ status: 500, data: {} }),
    });
    // A 5xx retries once (HEALTH_QUERY_RETRY) before the error shows.
    expect(await screen.findByText(copy.loadFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: EN_TEXT.access.errors.retry })).toBeInTheDocument();
  });

  it('says so when the role may not view the log', async () => {
    await open(TEST_USER, {
      [`GET ${REVIEWER.SESSIONS}`]: () => ({ status: 403, data: {} }),
    });
    expect(await screen.findByText(copy.forbidden)).toBeInTheDocument();
  });

  it('shows one notice and no switch or table while the server has the feature off', async () => {
    const off: FakeHandler = () => ({
      status: 404,
      data: { errorCode: 'REVIEWER_FEATURE_OFF' },
    });
    const { api } = await open(TEST_USER, {
      [`GET ${REVIEWER.STATUS}`]: off,
      [`GET ${REVIEWER.SESSIONS}`]: off,
    });
    expect(await screen.findByText(copy.featureOff.title)).toBeInTheDocument();
    expect(screen.getByText(copy.featureOff.hint)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(api.callsTo(`GET ${REVIEWER.STATUS}`)).toHaveLength(1);
    expect(api.callsTo(`GET ${REVIEWER.SESSIONS}`)).toHaveLength(1);
  });

  it('asks before switching off, then ends sessions', async () => {
    const put = vi.fn<FakeHandler>(() => ({
      status: 200,
      data: { enabled: false },
    }));
    const user = userEvent.setup();
    await open(TEST_USER, {
      [`GET ${REVIEWER.SESSIONS}`]: () => listOf([session()]),
      [`PUT ${REVIEWER.SETTINGS}`]: put,
    });
    const toggle = await screen.findByRole('switch', {
      name: copy.switch.label,
    });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    expect(put).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: copy.confirmOff.submit }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: copy.switch.label })).not.toBeChecked(),
    );
  });

  it('switches on without a prompt', async () => {
    const put = vi.fn<FakeHandler>(() => ({
      status: 200,
      data: { enabled: true },
    }));
    const user = userEvent.setup();
    await open(TEST_USER, {
      [`GET ${REVIEWER.STATUS}`]: () => ({
        status: 200,
        data: { enabled: false },
      }),
      [`GET ${REVIEWER.SESSIONS}`]: () => listOf([]),
      [`PUT ${REVIEWER.SETTINGS}`]: put,
    });
    await user.click(await screen.findByRole('switch', { name: copy.switch.label }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  });

  it('keeps the switch read-only for a role that can only read', async () => {
    const viewer: CurrentUser = { ...TEST_USER, id: 'acc_v', role: 'auditor' };
    await open(viewer, { [`GET ${REVIEWER.SESSIONS}`]: () => listOf([session()]) }, [
      roleWith('auditor', ['read']),
    ]);
    expect(await screen.findByRole('switch', { name: copy.switch.label })).toBeDisabled();
  });

  it('reports a failed change and leaves the switch as it was', async () => {
    const user = userEvent.setup();
    await open(TEST_USER, {
      [`GET ${REVIEWER.STATUS}`]: () => ({
        status: 200,
        data: { enabled: false },
      }),
      [`GET ${REVIEWER.SESSIONS}`]: () => listOf([]),
      [`PUT ${REVIEWER.SETTINGS}`]: () => ({ status: 500, data: {} }),
    });
    const toggle = await screen.findByRole('switch', {
      name: copy.switch.label,
    });
    await user.click(toggle);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(toggle).not.toBeChecked();
  });
});

describe('reviewer mode in the shell', () => {
  it('shows the read-only banner and no security link or reviewer nav', async () => {
    const { services } = createTestServices(reviewerPassHandlers(['media']));
    startReviewerSession(services, ['media']);
    renderApp(services, APP_ROUTES.ROLES);
    expect(await screen.findByText(copy.banner.message)).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: EN_TEXT.access.nav.reviewer }),
    ).not.toBeInTheDocument();
  });

  it('does not show the banner to an owner', async () => {
    await open(TEST_USER, { [`GET ${REVIEWER.SESSIONS}`]: () => listOf([]) });
    await screen.findByText(copy.empty);
    expect(screen.queryByText(copy.banner.message)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: EN_TEXT.access.nav.reviewer })).toBeInTheDocument();
  });
});
