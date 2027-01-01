import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { SignInStats, SignInStatsRange } from '@features/audit-logs/AuditLogs.api';
import type { CurrentUser } from '@features/auth/session/store/Auth.slice';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
  TEST_USER,
} from '@test/RenderApp.fixture';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const STATS = `GET ${API_ENDPOINTS.AUDIT_LOGS.SIGN_IN_STATS}`;
const copy = EN_TEXT.status.signIns;
const FAILURE_WAIT_MS = 8_000;
const HOUR_MS = 3_600_000;
const FIRST_HOUR = Date.parse('2027-01-01T00:00:00.000Z');

function statsOf(overrides: Partial<SignInStats> = {}): SignInStats {
  return {
    range: '24h',
    bucket: 'hour',
    storedFrom: null,
    buckets: Array.from({ length: 24 }, (_, index) => ({
      start: new Date(FIRST_HOUR + index * HOUR_MS).toISOString(),
      succeeded: index === 23 ? 6 : 0,
      failed: index === 23 ? 2 : 0,
      blocked: index === 23 ? 4 : 0,
    })),
    totals: { succeeded: 6, failed: 2, blocked: 4 },
    signals: { failedSources: 21, unknownEmails: 22, wrongCodes: 23 },
    alerts: [],
    ...overrides,
  };
}

const answer = (stats: SignInStats) => vi.fn<FakeHandler>(() => ({ status: 200, data: stats }));

async function openAs(role: CurrentUser['role'], stats: FakeHandler) {
  const { services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 'tok' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: { ...TEST_USER, role } }),
    [STATS]: stats,
  });
  await services.session.restore();
  renderApp(services, APP_ROUTES.HOME);
}

const findSection = () => screen.findByRole('region', { name: copy.title });

describe('SignInSecuritySection (SA-23)', () => {
  it('shows the owner the failure share, each series, the signs and the way to the sign-ins', async () => {
    await openAs('owner', answer(statsOf()));
    const section = within(await findSection());
    expect(await section.findByText(copy.chart.summary(2, 8, 25))).toBeVisible();
    expect(section.getByText(copy.quiet)).toBeVisible();
    for (const value of ['6', '2', '4', '21', '22', '23']) {
      expect(section.getByText(value, { selector: 'dd' })).toBeVisible();
    }
    fireEvent.change(section.getByRole('slider'), { target: { value: '0' } });
    fireEvent.change(section.getByRole('slider'), { target: { value: '23' } });
    expect(section.getByRole('slider').getAttribute('aria-valuetext')).toContain(
      copy.chart.value(6, 2, 4),
    );
    expect(section.getByRole('link', { name: copy.openSignIns })).toHaveAttribute(
      'href',
      `${APP_ROUTES.AUDIT_LOGS}?view=sign-ins`,
    );
  });

  it('warns about each sign of an attack', async () => {
    await openAs('owner', answer(statsOf({ alerts: ['many_unsuccessful', 'wrong_codes'] })));
    const alert = await screen.findByText(copy.alertTitle);
    expect(alert.closest('[role="alert"]')).toHaveTextContent(copy.alerts.many_unsuccessful);
    expect(alert.closest('[role="alert"]')).toHaveTextContent(copy.alerts.wrong_codes);
    expect(screen.queryByText(copy.quiet)).not.toBeInTheDocument();
  });

  it('shows no percentage when nothing was checked, and names the start of the log', async () => {
    const storedFrom = '2027-01-01T05:00:00.000Z';
    await openAs(
      'owner',
      answer(statsOf({ totals: { succeeded: 0, failed: 0, blocked: 4 }, storedFrom })),
    );
    expect(await screen.findByText(copy.chart.none)).toBeVisible();
    expect(screen.getByText(/The audit log starts on/)).toBeVisible();
  });

  it('asks for the chosen range', async () => {
    const asked: SignInStatsRange[] = [];
    await openAs('owner', ({ params }) => {
      const { range } = params as { range: SignInStatsRange };
      asked.push(range);
      return { status: 200, data: statsOf({ range, bucket: range === '24h' ? 'hour' : 'day' }) };
    });
    const section = within(await findSection());
    await userEvent.click(section.getByRole('button', { name: copy.ranges['7d'] }));
    expect(await section.findByText(copy.chart.dayNote, { exact: false })).toBeVisible();
    expect(asked).toEqual(['24h', '7d']);
  });

  it('shows an admin nothing and sends no request', async () => {
    const stats = answer(statsOf());
    await openAs('admin', stats);
    await screen.findByRole('heading', { name: EN_TEXT.status.cardTitle });
    expect(screen.queryByText(copy.title)).not.toBeInTheDocument();
    expect(stats).not.toHaveBeenCalled();
  });

  it('shows a reviewer who may see the other charts nothing and sends no request', async () => {
    const stats = answer(statsOf());
    const { services } = createTestServices({
      ...reviewerPassHandlers(['activity_stats']),
      [STATS]: stats,
    });
    startReviewerSession(services, ['activity_stats']);
    renderApp(services, APP_ROUTES.HOME);
    await screen.findByRole('region', { name: EN_TEXT.status.activity.title });
    expect(screen.queryByText(copy.title)).not.toBeInTheDocument();
    expect(stats).not.toHaveBeenCalled();
  });

  it('hides old numbers on an error, and retries', async () => {
    let isDown = true;
    await openAs('owner', () =>
      isDown ? { status: 500, data: {} } : { status: 200, data: statsOf() },
    );
    const section = within(await findSection());
    expect(await section.findByText(copy.error, {}, { timeout: FAILURE_WAIT_MS })).toBeVisible();
    isDown = false;
    await userEvent.click(section.getByRole('button', { name: copy.retry }));
    expect(await section.findByText(copy.quiet)).toBeVisible();
  }, 15_000);
});
