import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { ActivityStats, ActivityStatsDays } from '@features/audit-logs/AuditLogs.api';
import type { CurrentUser } from '@features/auth/session/store/Auth.slice';
import { formatUtcDay } from '@lib/DateFormat.rules';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
  TEST_USER,
} from '@test/RenderApp.fixture';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const STATS = `GET ${API_ENDPOINTS.ACTIVITY_STATS}`;
const copy = EN_TEXT.status.activity;
const FAILURE_WAIT_MS = 8_000;

const owner: CurrentUser = { ...TEST_USER, role: 'owner' };
const admin: CurrentUser = { ...TEST_USER, role: 'admin' };

const dayOf = (index: number) => `2027-01-${String(index + 1).padStart(2, '0')}`;

function statsOf(days: ActivityStatsDays, overrides: Partial<ActivityStats> = {}): ActivityStats {
  return {
    days,
    from: dayOf(0),
    to: dayOf(days - 1),
    dataFrom: dayOf(0),
    daily: Array.from({ length: days }, (_, index) => ({
      date: dayOf(index),
      reviewerVisits: index + 1,
      reviewerReads: 0,
    })),
    groups: [
      { group: 'reviewer', count: 28 },
      { group: 'media', count: 3 },
    ],
    ...overrides,
  };
}

const answer = (stats: ActivityStats): FakeHandler =>
  vi.fn<FakeHandler>(() => ({ status: 200, data: stats }));

async function openAs(user: CurrentUser, stats: FakeHandler) {
  const { services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 'tok' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: user }),
    [STATS]: stats,
  });
  await services.session.restore();
  renderApp(services, APP_ROUTES.HOME);
}

function openAsReviewer(subjects: string[], stats: FakeHandler) {
  const { services } = createTestServices({
    ...reviewerPassHandlers(subjects),
    [STATS]: stats,
  });
  startReviewerSession(services, subjects);
  renderApp(services, APP_ROUTES.HOME);
}

const findSection = () => screen.findByRole('region', { name: copy.title });

describe('ActivitySection access (SA-21)', () => {
  it('shows the owner the three charts and a link to the audit log', async () => {
    await openAs(owner, answer(statsOf(7)));
    const section = await findSection();
    const visits = await within(section).findByRole('list', { name: copy.charts.visits.title });
    expect(within(visits).getAllByRole('listitem')).toHaveLength(7);
    expect(
      within(section).getByRole('list', { name: copy.charts.reads.title }),
    ).toBeInTheDocument();
    expect(within(section).getByText(copy.charts.groups.labels.media)).toBeVisible();
    expect(within(section).getByRole('link', { name: copy.openAuditLog })).toHaveAttribute(
      'href',
      APP_ROUTES.AUDIT_LOGS,
    );
  });

  it('shows a granted reviewer the charts without the audit log link', async () => {
    openAsReviewer(['activity_stats'], answer(statsOf(7)));
    const section = await findSection();
    await within(section).findByRole('list', { name: copy.charts.visits.title });
    expect(within(section).queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows a reviewer without the grant nothing and sends no request', async () => {
    const stats = answer(statsOf(7));
    openAsReviewer(['media'], stats);
    await screen.findByRole('heading', { name: EN_TEXT.status.cardTitle });
    expect(screen.queryByText(copy.title)).not.toBeInTheDocument();
    expect(stats).not.toHaveBeenCalled();
  });

  it('shows an admin without the grant nothing and sends no request', async () => {
    const stats = answer(statsOf(7));
    await openAs(admin, stats);
    await screen.findByRole('heading', { name: EN_TEXT.status.cardTitle });
    expect(screen.queryByText(copy.title)).not.toBeInTheDocument();
    expect(stats).not.toHaveBeenCalled();
  });
});

describe('ActivitySection charts', () => {
  it('names the picked day for sight and for a screen reader, and returns to the total', async () => {
    await openAs(owner, answer(statsOf(7)));
    const slider = await screen.findByRole('slider', { name: copy.charts.visits.title });
    const readout = within(screen.getByRole('region', { name: copy.charts.visits.title }));
    const textOf = (index: number, value: string) => `${formatUtcDay(dayOf(index))}: ${value}`;
    expect(readout.getByText(copy.charts.visits.total(28))).toBeVisible();
    act(() => slider.focus());
    expect(slider).toHaveAttribute('aria-valuetext', textOf(6, '7 visits'));
    fireEvent.change(slider, { target: { value: '0' } });
    expect(slider).toHaveAttribute('aria-valuetext', textOf(0, '1 visit'));
    expect(readout.getByText(textOf(0, '1 visit'), { selector: 'p' })).toBeVisible();
    act(() => slider.blur());
    expect(readout.getByText(copy.charts.visits.total(28))).toBeVisible();
  });

  it('asks for 30 days when the switch is used', async () => {
    await openAs(owner, ({ params }) => ({
      status: 200,
      data: statsOf((params as { days: ActivityStatsDays }).days),
    }));
    const section = await findSection();
    await within(section).findByRole('list', { name: copy.charts.visits.title });
    await userEvent.click(within(section).getByRole('button', { name: copy.range(30) }));
    expect(within(section).getByRole('button', { name: copy.range(30) })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await vi.waitFor(() =>
      expect(
        within(within(section).getByRole('list', { name: copy.charts.visits.title })).getAllByRole(
          'listitem',
        ),
      ).toHaveLength(30),
    );
  });

  it('names the first counted day when older rows are gone', async () => {
    await openAs(
      owner,
      answer(statsOf(7, { dataFrom: dayOf(3), daily: statsOf(7).daily.slice(3) })),
    );
    expect(await screen.findByText(copy.dataFrom(formatUtcDay(dayOf(3))))).toBeVisible();
  });

  it('says so when no whole day is stored', async () => {
    await openAs(owner, answer(statsOf(7, { dataFrom: null, daily: [] })));
    expect(await screen.findByText(copy.empty)).toBeVisible();
  });

  it('keeps the rest of the page on an error, and retries', async () => {
    let isDown = true;
    await openAs(owner, () =>
      isDown ? { status: 500, data: {} } : { status: 200, data: statsOf(7) },
    );
    expect(await screen.findByText(copy.error, {}, { timeout: FAILURE_WAIT_MS })).toBeVisible();
    expect(screen.getByRole('heading', { name: EN_TEXT.status.cardTitle })).toBeVisible();
    isDown = false;
    await userEvent.click(within(await findSection()).getByRole('button', { name: copy.retry }));
    expect(await screen.findByRole('list', { name: copy.charts.visits.title })).toBeInTheDocument();
  }, 15_000);
});
