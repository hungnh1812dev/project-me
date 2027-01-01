import { Clock } from '../../../common/time/Clock.service';
import {
  SIGN_IN_ALERT_THRESHOLDS,
  SIGN_IN_STATS_CACHE_TTL_MS,
  SignInStatsService,
  type SignInPeaks,
  type SignInStatsStore,
} from './SignInStats.service';

const NOW = Date.parse('2027-01-10T12:34:00.000Z');
const { UNSUCCESSFUL, WRONG_CODES } = SIGN_IN_ALERT_THRESHOLDS;

function setup(peaks: SignInPeaks = { unsuccessful: 0, wrongCodes: 0 }, oldestAt = new Date(0)) {
  let now = NOW;
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockImplementation(() => now);
  const store = {
    findSignInBuckets: jest.fn<
      ReturnType<SignInStatsStore['findSignInBuckets']>,
      Parameters<SignInStatsStore['findSignInBuckets']>
    >(() =>
      Promise.resolve([
        { start: new Date('2027-01-10T12:00:00.000Z'), succeeded: 1, failed: 2, blocked: 3 },
        { start: new Date('2027-01-10T00:00:00.000Z'), succeeded: 4, failed: 0, blocked: 0 },
      ]),
    ),
    findSignInSignals: jest.fn(() =>
      Promise.resolve({ failedSources: 1, unknownEmails: 2, wrongCodes: 0 }),
    ),
    findSignInPeaks: jest.fn<Promise<SignInPeaks>, [Date]>(() => Promise.resolve(peaks)),
    oldestCreatedAt: jest.fn(() => Promise.resolve(oldestAt)),
  } satisfies SignInStatsStore;
  return {
    service: new SignInStatsService(store, clock),
    store,
    moveTo: (time: number) => {
      now = time;
    },
  };
}

describe('SignInStatsService (SA-23)', () => {
  it('answers 24 hours that end with the running one, empty hours as 0', async () => {
    const { service, store } = setup();
    const stats = await service.statsOf('24h');
    expect(stats.buckets).toHaveLength(24);
    expect(stats.buckets[0]?.start).toBe('2027-01-09T13:00:00.000Z');
    expect(stats.buckets.at(-1)).toEqual({
      start: '2027-01-10T12:00:00.000Z',
      succeeded: 1,
      failed: 2,
      blocked: 3,
    });
    expect(stats.buckets.at(-2)).toMatchObject({ succeeded: 0, failed: 0, blocked: 0 });
    expect(stats.totals).toEqual({ succeeded: 5, failed: 2, blocked: 3 });
    expect(stats.storedFrom).toBeNull();
    expect(store.findSignInPeaks.mock.calls[0]?.[0].toISOString()).toBe('2027-01-09T12:34:00.000Z');
  });

  it.each([
    ['7d', 7, '2027-01-04T00:00:00.000Z'],
    ['30d', 30, '2026-12-12T00:00:00.000Z'],
  ] as const)('answers %s as UTC days that end today', async (range, count, first) => {
    const { service } = setup();
    const { buckets, bucket } = await service.statsOf(range);
    expect([bucket, buckets.length, buckets[0]?.start]).toEqual(['day', count, first]);
    expect(buckets.at(-1)).toMatchObject({ start: '2027-01-10T00:00:00.000Z', succeeded: 4 });
  });

  it('names the oldest row only when the range starts before it', async () => {
    const oldest = new Date('2027-01-08T05:00:00.000Z');
    const { service } = setup(undefined, oldest);
    expect((await service.statsOf('7d')).storedFrom).toBe(oldest.toISOString());
    expect((await service.statsOf('24h')).storedFrom).toBeNull();
  });

  it.each([
    [UNSUCCESSFUL - 1, WRONG_CODES - 1, []],
    [UNSUCCESSFUL, 0, ['many_unsuccessful']],
    [WRONG_CODES, WRONG_CODES, ['wrong_codes']],
    [UNSUCCESSFUL, WRONG_CODES, ['many_unsuccessful', 'wrong_codes']],
  ])('with a peak of %i unsuccessful and %i wrong codes warns %j', async (all, codes, alerts) => {
    const { service } = setup({ unsuccessful: all, wrongCodes: codes });
    expect((await service.statsOf('30d')).alerts).toEqual(alerts);
  });

  it('computes each range once a minute, and again after rows were deleted', async () => {
    const { service, store, moveTo } = setup();
    await Promise.all([service.statsOf('24h'), service.statsOf('24h'), service.statsOf('7d')]);
    expect(store.findSignInBuckets).toHaveBeenCalledTimes(2);
    moveTo(NOW + SIGN_IN_STATS_CACHE_TTL_MS);
    await service.statsOf('24h');
    service.dropCached();
    await service.statsOf('24h');
    expect(store.findSignInBuckets).toHaveBeenCalledTimes(4);
  });
});
