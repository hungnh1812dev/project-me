import { MS_PER_MINUTE } from '../../../common/constants/Time.constants';
import { DOMAIN_ERROR_KINDS } from '../../../common/errors/Domain.errors';
import {
  REVIEWER_END_REASONS,
  REVIEWER_IDLE_TIMEOUT_MS,
  REVIEWER_MAX_SEATS,
  REVIEWER_MAX_SEATS_PER_IP,
  REVIEWER_SEAT_RELEASE_DELAY_MS,
} from './Reviewer.constants';
import {
  admitReviewerEntry,
  idleMomentOf,
  isReviewerPassIdle,
  isReviewerPassUsable,
  isReviewerSessionIdle,
  retryAfterSecondsOf,
  reviewerFeatureOff,
  reviewerIpLimited,
  reviewerKeyOf,
  seatReleaseAtOf,
  seatsHeldAt,
  type ReviewerPassSession,
  type ReviewerSeatSession,
} from './ReviewerAdmission.rules';

const NOW = 1_000_000_000;
const RELEASE = REVIEWER_SEAT_RELEASE_DELAY_MS;
const FIVE_MINUTES = 5 * MS_PER_MINUTE;

function seat(over: Partial<ReviewerSeatSession> & { id: number }): ReviewerSeatSession {
  return {
    ipHmac: `ip-${over.id}`,
    reviewerKey: `key-${over.id}`,
    endedAt: null,
    endReason: null,
    seatReleasedAt: null,
    lastActiveAt: new Date(NOW),
    ...over,
  };
}

describe('ReviewerAdmission.rules', () => {
  it('keeps the canonical seat values', () => {
    expect([REVIEWER_MAX_SEATS, REVIEWER_MAX_SEATS_PER_IP, RELEASE]).toEqual([5, 2, FIVE_MINUTES]);
  });

  it('derives one stable key per ip, browser and device id', () => {
    const parts = { ipHmac: 'a', uaHmac: 'b', deviceId: 'c' };
    expect(reviewerKeyOf(parts)).toMatch(/^[0-9a-f]{64}$/);
    expect(reviewerKeyOf(parts)).toBe(reviewerKeyOf({ ...parts }));
    expect(reviewerKeyOf({ ...parts, deviceId: 'd' })).not.toBe(reviewerKeyOf(parts));
    expect(reviewerKeyOf({ ...parts, ipHmac: 'x' })).not.toBe(reviewerKeyOf(parts));
    expect(reviewerKeyOf({ ...parts, uaHmac: 'x' })).not.toBe(reviewerKeyOf(parts));
  });

  it('releases an ended seat 5 minutes after the end', () => {
    const endedAt = new Date(NOW);
    expect(seatReleaseAtOf(seat({ id: 1, endedAt }))).toBe(NOW + RELEASE);
    expect(seatsHeldAt([seat({ id: 1, endedAt })], NOW + RELEASE - 1)).toHaveLength(1);
    expect(seatsHeldAt([seat({ id: 1, endedAt })], NOW + RELEASE)).toHaveLength(0);
  });

  it('releases the seat of a session with no request at its idle moment, not later', () => {
    const open = seat({ id: 1, lastActiveAt: new Date(NOW) });
    const idleMoment = NOW + REVIEWER_IDLE_TIMEOUT_MS;
    expect(idleMomentOf(open.lastActiveAt)).toBe(idleMoment);
    expect(seatReleaseAtOf(open)).toBe(idleMoment);
    expect(seatsHeldAt([open], idleMoment - 1)).toHaveLength(1);
    expect(seatsHeldAt([open], idleMoment)).toHaveLength(0);
  });

  it('releases an idle-ended seat at its end (the idle moment), with no release delay', () => {
    const ended = seat({ id: 1, endedAt: new Date(NOW), endReason: REVIEWER_END_REASONS.IDLE });
    expect(seatReleaseAtOf(ended)).toBe(NOW);
    expect(seatsHeldAt([ended], NOW)).toHaveLength(0);
  });

  it('tells an open session past its idle moment from one just under it or already ended', () => {
    const lastActiveAt = new Date(NOW);
    const idleMoment = NOW + REVIEWER_IDLE_TIMEOUT_MS;
    expect(isReviewerSessionIdle({ endedAt: null, lastActiveAt }, idleMoment - 1)).toBe(false);
    expect(isReviewerSessionIdle({ endedAt: null, lastActiveAt }, idleMoment)).toBe(true);
    expect(isReviewerSessionIdle({ endedAt: new Date(NOW), lastActiveAt }, idleMoment)).toBe(false);
  });

  describe('pass states (RV-16)', () => {
    const caller = { ipHmac: 'ip', uaHmac: 'ua' };
    const idleMoment = NOW + REVIEWER_IDLE_TIMEOUT_MS;
    const pass = (patch: Partial<ReviewerPassSession> = {}): ReviewerPassSession => ({
      endedAt: null,
      endReason: null,
      lastActiveAt: new Date(NOW),
      expiresAt: new Date(idleMoment + FIVE_MINUTES),
      ipHmac: 'ip',
      uaHmac: 'ua',
      accountTokenVersion: 1,
      ...patch,
    });

    it('a pass is usable just under its idle moment and neither usable nor idle-refused to a stranger past it', () => {
      expect(isReviewerPassUsable(pass(), caller, idleMoment - 1)).toBe(true);
      expect(isReviewerPassIdle(pass(), caller, idleMoment - 1)).toBe(false);
      expect(isReviewerPassUsable(pass(), caller, idleMoment)).toBe(false);
      expect(isReviewerPassIdle(pass(), caller, idleMoment)).toBe(true);
      expect(isReviewerPassIdle(pass(), { ...caller, ipHmac: 'other' }, idleMoment)).toBe(false);
      expect(isReviewerPassIdle(pass(), { ...caller, uaHmac: 'other' }, idleMoment)).toBe(false);
    });

    it('a session ended idle is idle, never usable; one ended any other way is neither', () => {
      const endedIdle = pass({
        endedAt: new Date(idleMoment),
        endReason: REVIEWER_END_REASONS.IDLE,
      });
      expect(isReviewerPassIdle(endedIdle, caller, idleMoment + 1)).toBe(true);
      expect(isReviewerPassUsable(endedIdle, caller, idleMoment + 1)).toBe(false);
      const left = pass({ endedAt: new Date(NOW + 1) });
      expect(isReviewerPassIdle(left, caller, NOW + 2)).toBe(false);
      expect(isReviewerPassUsable(left, caller, NOW + 2)).toBe(false);
    });

    it('a pass past its 48 h is never idle-answered', () => {
      const expired = pass({ expiresAt: new Date(idleMoment) });
      expect(isReviewerPassIdle(expired, caller, idleMoment)).toBe(false);
    });
  });

  it('frees the seat at seatReleasedAt whatever the end time says', () => {
    const released = seat({
      id: 1,
      endedAt: new Date(NOW - 1_000),
      seatReleasedAt: new Date(NOW),
    });
    expect(seatReleaseAtOf(released)).toBe(NOW);
    expect(seatsHeldAt([released], NOW)).toEqual([]);
  });

  it('answers Retry-After as the first release, rounded up, never below 1 second', () => {
    const early = seat({ id: 1, endedAt: new Date(NOW - RELEASE + 1_500) });
    const late = seat({ id: 2, endedAt: new Date(NOW) });
    expect(retryAfterSecondsOf([late, early], NOW)).toBe(2);
    expect(retryAfterSecondsOf([late], NOW)).toBe(RELEASE / 1000);
    expect(retryAfterSecondsOf([seat({ id: 3, endedAt: new Date(NOW - RELEASE) })], NOW)).toBe(1);
  });

  describe('admitReviewerEntry', () => {
    const entry = { ipHmac: 'ip-new', reviewerKey: 'key-new', nowMs: NOW };

    it('admits while seats are free', () => {
      const sessions = [1, 2, 3, 4].map((id) => seat({ id }));
      expect(admitReviewerEntry({ ...entry, sessions })).toEqual({ replacedSessionIds: [] });
    });

    it('refuses the third seat of one IP with 429 IP_LIMITED', () => {
      const sessions = [1, 2].map((id) => seat({ id, ipHmac: 'ip-new' }));
      expect(() => admitReviewerEntry({ ...entry, sessions })).toThrow(
        expect.objectContaining({
          errorCode: 'REVIEWER_IP_LIMITED',
          kind: 'rate_limited',
        }) as Error,
      );
    });

    it('refuses the sixth seat with 429 CAPACITY_REACHED and the first release', () => {
      const sessions = [1, 2, 3, 4, 5].map((id) =>
        seat({ id, endedAt: new Date(NOW - id * 1_000) }),
      );
      const error = (() => {
        try {
          return admitReviewerEntry({ ...entry, sessions });
        } catch (caught) {
          return caught;
        }
      })();
      expect(error).toMatchObject({
        errorCode: 'REVIEWER_CAPACITY_REACHED',
        kind: 'rate_limited',
        retryAfterSeconds: (RELEASE - 5_000) / 1000,
      });
    });

    it('frees a seat once its release passed', () => {
      const sessions = [
        seat({ id: 1, endedAt: new Date(NOW - RELEASE) }),
        ...[2, 3, 4, 5].map((id) => seat({ id })),
      ];
      expect(admitReviewerEntry({ ...entry, sessions }).replacedSessionIds).toEqual([]);
    });

    it('lets the same reviewer re-enter at a full house and replaces its session', () => {
      const sessions = [1, 2, 3, 4, 5].map((id) => seat({ id, ipHmac: 'ip-new' }));
      const result = admitReviewerEntry({ ...entry, reviewerKey: 'key-3', sessions });
      expect(result.replacedSessionIds).toEqual([3]);
    });

    it('lets the same reviewer take its seat back within the release delay of its end', () => {
      const sessions = [seat({ id: 1, ipHmac: 'ip-new', endedAt: new Date(NOW - RELEASE + 1) })];
      expect(
        admitReviewerEntry({ ...entry, reviewerKey: 'key-1', sessions }).replacedSessionIds,
      ).toEqual([1]);
    });

    it('treats another browser on the same IP as another reviewer', () => {
      const sessions = [seat({ id: 1, ipHmac: 'ip-new' })];
      expect(admitReviewerEntry({ ...entry, sessions }).replacedSessionIds).toEqual([]);
    });
  });

  it('builds a rate_limited error carrying the Retry-After seconds', () => {
    const error = reviewerIpLimited(42);
    expect(error.kind).toBe(DOMAIN_ERROR_KINDS.RATE_LIMITED);
    expect(error.retryAfterSeconds).toBe(42);
  });

  it('answers a not-found refusal with the feature-off code', () => {
    expect(reviewerFeatureOff()).toMatchObject({
      kind: 'not_found',
      errorCode: 'REVIEWER_FEATURE_OFF',
      message: 'Reviewer access is turned off on this server.',
    });
  });
});
