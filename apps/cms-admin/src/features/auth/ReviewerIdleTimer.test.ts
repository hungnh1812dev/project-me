import { createApiClient } from '@apis/client/Api.client';
import { API_ERROR_CODES } from '@configs/Http.constants';
import { createFakeApi, TEST_API_BASE_URL } from '@test/FakeApi.fixture';

import { createReviewerIdleTimer, isReviewerSessionIdle } from './ReviewerIdleTimer';

const IDLE_SECONDS = 300;
const IDLE_MS = IDLE_SECONDS * 1000;

describe('createReviewerIdleTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls back once the idle length passed since the grant', () => {
    const onIdleElapsed = vi.fn<() => void>();
    const timer = createReviewerIdleTimer(onIdleElapsed);
    timer.arm(IDLE_SECONDS);
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect(onIdleElapsed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onIdleElapsed).toHaveBeenCalledTimes(1);
  });

  it('starts the length again on each request', () => {
    const onIdleElapsed = vi.fn<() => void>();
    const timer = createReviewerIdleTimer(onIdleElapsed);
    timer.arm(IDLE_SECONDS);
    vi.advanceTimersByTime(IDLE_MS - 1000);
    timer.markRequest();
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect(onIdleElapsed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onIdleElapsed).toHaveBeenCalledTimes(1);
  });

  it('does not restart the countdown when a renewed grant arrives', () => {
    const onIdleElapsed = vi.fn<() => void>();
    const timer = createReviewerIdleTimer(onIdleElapsed);
    timer.arm(IDLE_SECONDS);
    vi.advanceTimersByTime(IDLE_MS - 1000);
    timer.arm(IDLE_SECONDS);
    vi.advanceTimersByTime(1000);
    expect(onIdleElapsed).toHaveBeenCalledTimes(1);
  });

  it('counts a full length again after restart', () => {
    const onIdleElapsed = vi.fn<() => void>();
    const timer = createReviewerIdleTimer(onIdleElapsed);
    timer.arm(IDLE_SECONDS);
    vi.advanceTimersByTime(IDLE_MS);
    timer.restart();
    vi.advanceTimersByTime(IDLE_MS);
    expect(onIdleElapsed).toHaveBeenCalledTimes(2);
  });

  it('stays off without a usable idle length, and after disarm', () => {
    const onIdleElapsed = vi.fn<() => void>();
    const timer = createReviewerIdleTimer(onIdleElapsed);
    timer.arm(undefined);
    timer.markRequest();
    timer.arm(0);
    vi.advanceTimersByTime(IDLE_MS);
    expect(onIdleElapsed).not.toHaveBeenCalled();
    timer.arm(IDLE_SECONDS);
    timer.disarm();
    vi.advanceTimersByTime(IDLE_MS);
    expect(onIdleElapsed).not.toHaveBeenCalled();
    expect(timer.idleTimeoutSecondsOf()).toBeNull();
  });

  it('keeps the granted length for the sign-in message until disarm', () => {
    const timer = createReviewerIdleTimer(() => undefined);
    timer.arm(IDLE_SECONDS);
    expect(timer.idleTimeoutSecondsOf()).toBe(IDLE_SECONDS);
  });
});

describe('isReviewerSessionIdle', () => {
  async function failureOf(status: number, data: unknown) {
    const api = createFakeApi({ 'GET /x': () => ({ status, data }) });
    const client = createApiClient(TEST_API_BASE_URL, { adapter: api.adapter });
    return client.get('/x').catch((error: unknown) => error);
  }

  it('is true only for a 401 with the idle error code', async () => {
    expect(
      isReviewerSessionIdle(
        await failureOf(401, { errorCode: API_ERROR_CODES.REVIEWER_SESSION_IDLE }),
      ),
    ).toBe(true);
    expect(
      isReviewerSessionIdle(await failureOf(401, { errorCode: 'REVIEWER_PASS_INVALID' })),
    ).toBe(false);
    expect(
      isReviewerSessionIdle(
        await failureOf(403, { errorCode: API_ERROR_CODES.REVIEWER_SESSION_IDLE }),
      ),
    ).toBe(false);
    expect(isReviewerSessionIdle(new Error('x'))).toBe(false);
  });
});
