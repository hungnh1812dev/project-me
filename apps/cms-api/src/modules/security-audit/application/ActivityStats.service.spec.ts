import { Clock } from '../../../common/time/Clock.service';
import { AUDIT_ACTIONS } from '../domain/SecurityAudit.constants';
import {
  ACTIVITY_STATS_ACTIONS_BY_GROUP,
  ACTIVITY_STATS_CACHE_TTL_MS,
  ActivityStatsService,
  type ActivityCount,
  type ActivityCountQuery,
  type ActivityStatsStore,
} from './ActivityStats.service';

const NOON = Date.parse('2027-01-10T12:00:00.000Z');
const LONG_AGO = new Date('2026-01-01T00:00:00.000Z');

function setup(counts: readonly ActivityCount[] = [], oldestAt: Date | null = LONG_AGO) {
  let now = NOON;
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockImplementation(() => now);
  const findActivityCounts = jest.fn<Promise<readonly ActivityCount[]>, [ActivityCountQuery]>(() =>
    Promise.resolve(counts),
  );
  const store: ActivityStatsStore = {
    findActivityCounts,
    oldestCreatedAt: jest.fn(() => Promise.resolve(oldestAt)),
  };
  return {
    service: new ActivityStatsService(store, clock),
    findActivityCounts,
    moveTo: (time: number) => {
      now = time;
    },
  };
}

describe('SA-19 allowlist', () => {
  it('counts exactly the actions the spec lists', () => {
    expect(ACTIVITY_STATS_ACTIONS_BY_GROUP).toEqual({
      reviewer: ['reviewer.session_created', 'reviewer.request'],
      media: ['media.deleted', 'media.replaced'],
    });
  });

  it('asks the store for the allowlist only', async () => {
    const { service, findActivityCounts } = setup();
    await service.statsOf(7);
    expect(findActivityCounts.mock.calls[0]?.[0].actions).toEqual(
      Object.values(ACTIVITY_STATS_ACTIONS_BY_GROUP).flat(),
    );
  });
});

describe('ActivityStatsService.statsOf (SA-18)', () => {
  it('answers whole UTC days that end yesterday, with the counts per day and group', async () => {
    const { service, findActivityCounts } = setup([
      { date: '2027-01-03', action: AUDIT_ACTIONS.REVIEWER_SESSION_CREATED, count: 2 },
      { date: '2027-01-09', action: AUDIT_ACTIONS.REVIEWER_REQUEST, count: 5 },
      { date: '2027-01-09', action: AUDIT_ACTIONS.ROLE_CREATED, count: 1 },
      { date: '2027-01-08', action: AUDIT_ACTIONS.MEDIA_DELETED, count: 3 },
    ]);
    const stats = await service.statsOf(7);
    expect(stats).toMatchObject({
      days: 7,
      from: '2027-01-03',
      to: '2027-01-09',
      dataFrom: '2027-01-03',
      groups: [
        { group: 'reviewer', count: 7 },
        { group: 'media', count: 3 },
      ],
    });
    expect(stats.daily).toHaveLength(7);
    expect(stats.daily[0]).toEqual({ date: '2027-01-03', reviewerVisits: 2, reviewerReads: 0 });
    expect(stats.daily[6]).toEqual({ date: '2027-01-09', reviewerVisits: 0, reviewerReads: 5 });
    expect(findActivityCounts.mock.calls[0]?.[0]).toMatchObject({
      from: new Date('2027-01-03T00:00:00.000Z'),
      before: new Date('2027-01-10T00:00:00.000Z'),
    });
  });

  it.each([
    AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
    AUDIT_ACTIONS.ACCOUNT_INVITED,
    AUDIT_ACTIONS.ROLE_PERMISSIONS_REPLACED,
    AUDIT_ACTIONS.API_TOKEN_CREATED,
  ])('drops a %s row the store should never have answered', async (action) => {
    const { service } = setup([{ date: '2027-01-09', action, count: 9 }]);
    const stats = await service.statsOf(7);
    expect(stats.groups.map(({ count }) => count)).toEqual([0, 0]);
    expect(stats.daily.at(-1)).toMatchObject({ reviewerVisits: 0, reviewerReads: 0 });
  });

  it('starts after the day of the oldest row, which may have lost rows', async () => {
    const { service } = setup([], new Date('2027-01-06T09:00:00.000Z'));
    const stats = await service.statsOf(30);
    expect(stats.dataFrom).toBe('2027-01-07');
    expect(stats.daily.map(({ date }) => date)).toEqual(['2027-01-07', '2027-01-08', '2027-01-09']);
  });

  it.each([
    ['an empty log', null],
    ['a log that begins yesterday', new Date('2027-01-09T00:00:00.000Z')],
    ['a log that begins today', new Date('2027-01-10T01:00:00.000Z')],
  ])('answers no day and reads no count for %s', async (_case, oldestAt) => {
    const { service, findActivityCounts } = setup([], oldestAt);
    const stats = await service.statsOf(7);
    expect(stats).toMatchObject({ dataFrom: null, daily: [] });
    expect(stats.groups.every(({ count }) => count === 0)).toBe(true);
    expect(findActivityCounts).not.toHaveBeenCalled();
  });
});

describe('ActivityStatsService cache (SA-20)', () => {
  it('runs one computation for twenty callers at once', async () => {
    const { service, findActivityCounts } = setup();
    const answers = await Promise.all(Array.from({ length: 20 }, () => service.statsOf(7)));
    expect(findActivityCounts).toHaveBeenCalledTimes(1);
    expect(new Set(answers).size).toBe(1);
  });

  it('serves an answer until the lifetime ends, then computes again', async () => {
    const { service, findActivityCounts, moveTo } = setup();
    await service.statsOf(7);
    moveTo(NOON + ACTIVITY_STATS_CACHE_TTL_MS - 1);
    await service.statsOf(7);
    expect(findActivityCounts).toHaveBeenCalledTimes(1);
    moveTo(NOON + ACTIVITY_STATS_CACHE_TTL_MS);
    await service.statsOf(7);
    expect(findActivityCounts).toHaveBeenCalledTimes(2);
  });

  it('keeps the two ranges apart and begins a new entry at midnight UTC', async () => {
    const { service, findActivityCounts, moveTo } = setup();
    const beforeMidnight = Date.parse('2027-01-10T23:59:00.000Z');
    moveTo(beforeMidnight);
    expect((await service.statsOf(7)).days).toBe(7);
    expect((await service.statsOf(30)).days).toBe(30);
    expect(findActivityCounts).toHaveBeenCalledTimes(2);
    moveTo(beforeMidnight + 60_000);
    expect((await service.statsOf(7)).to).toBe('2027-01-10');
    expect(findActivityCounts).toHaveBeenCalledTimes(3);
  });

  it('keeps no failure', async () => {
    const { service, findActivityCounts } = setup();
    findActivityCounts.mockRejectedValueOnce(new Error('database down'));
    await expect(service.statsOf(7)).rejects.toThrow('database down');
    await expect(service.statsOf(7)).resolves.toMatchObject({ days: 7 });
    expect(findActivityCounts).toHaveBeenCalledTimes(2);
  });

  it('does not keep a computation that began before a drop', async () => {
    const { service, findActivityCounts } = setup();
    let finishOld: (counts: readonly ActivityCount[]) => void = () => undefined;
    findActivityCounts.mockImplementationOnce(
      () => new Promise((resolve) => (finishOld = resolve)),
    );
    const old = service.statsOf(7);
    await new Promise(setImmediate);
    service.dropCached();
    const fresh = await service.statsOf(7);
    finishOld([{ date: '2027-01-09', action: AUDIT_ACTIONS.MEDIA_DELETED, count: 4 }]);
    expect((await old).groups[1]?.count).toBe(4);
    expect(await service.statsOf(7)).toBe(fresh);
    expect(fresh.groups[1]?.count).toBe(0);
  });

  it('a late failure does not remove the entry that replaced it', async () => {
    const { service, findActivityCounts } = setup();
    let failOld: (error: Error) => void = () => undefined;
    findActivityCounts.mockImplementationOnce(
      () => new Promise((_resolve, reject) => (failOld = reject)),
    );
    const old = service.statsOf(7);
    await new Promise(setImmediate);
    service.dropCached();
    const fresh = await service.statsOf(7);
    failOld(new Error('late'));
    await expect(old).rejects.toThrow('late');
    expect(await service.statsOf(7)).toBe(fresh);
  });
});
