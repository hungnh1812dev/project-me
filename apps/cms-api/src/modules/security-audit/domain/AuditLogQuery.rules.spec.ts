import {
  auditLogFilterSchema,
  auditLogPurgeRangeSchema,
  REVIEWER_ACTIVITY_ACTIONS,
  REVIEWER_SESSION_METADATA_ACTIONS,
} from './AuditLogQuery.rules';

const NOW = new Date('2026-12-14T12:00:00.000Z');

describe('auditLogFilterSchema (SA-2)', () => {
  it('defaults page, pageSize and reviewerOnly', () => {
    expect(auditLogFilterSchema.parse({})).toEqual({
      reviewerOnly: false,
      failuresOnly: false,
      page: 1,
      pageSize: 20,
    });
  });

  it('parses every filter', () => {
    const parsed = auditLogFilterSchema.parse({
      from: '2026-12-01T00:00:00Z',
      to: '2026-12-02T00:00:00+00:00',
      action: 'role.created',
      actorType: 'api_token',
      reviewerOnly: 'true',
      reviewerSessionId: 'abc',
      origin: 'web',
      authMethod: 'password_email_otp',
      failuresOnly: 'true',
      requestId: 'req-1.a_b',
      ipHash: 'ab'.repeat(32),
      accountId: '019b0000-0000-7000-8000-000000000001',
      page: '2',
      pageSize: '100',
    });
    expect(parsed.from).toEqual(new Date('2026-12-01T00:00:00Z'));
    expect(parsed).toMatchObject({
      action: 'role.created',
      actorType: 'api_token',
      reviewerOnly: true,
      reviewerSessionId: 'abc',
      origin: 'web',
      authMethod: 'password_email_otp',
      failuresOnly: true,
      requestId: 'req-1.a_b',
      ipHash: 'ab'.repeat(32),
      accountId: '019b0000-0000-7000-8000-000000000001',
      page: 2,
      pageSize: 100,
    });
  });

  it.each([
    ['from', 'yesterday'],
    ['to', '2026-13-45'],
    ['action', 'nope.nothing'],
    ['actorType', 'robot'],
    ['reviewerOnly', 'yes'],
    ['origin', 'mars'],
    ['authMethod', 'magic'],
    ['failuresOnly', 'yes'],
    ['requestId', 'bad id!'],
    ['ipHash', 'ABC123'],
    ['accountId', 'not-a-uuid'],
    ['page', '0'],
    ['pageSize', '101'],
    ['unknown', 'x'],
  ])('names %s and never echoes its value', (name, value) => {
    const result = auditLogFilterSchema.safeParse({ [name]: value });
    expect(result.success).toBe(false);
    if (result.success) return;
    const issue = result.error.issues[0];
    expect(issue?.path.length ? issue.path[0] : issue?.code).toBeDefined();
    expect(JSON.stringify(result.error.issues)).not.toContain(value);
  });
});

describe('reviewer activity actions (SA-2, RV-16)', () => {
  it('lists the idle end with reviewer activity and finds it by its session metadata', () => {
    expect(REVIEWER_ACTIVITY_ACTIONS).toContain('reviewer.idle_end');
    expect(REVIEWER_SESSION_METADATA_ACTIONS).toEqual([
      'reviewer.request',
      'reviewer.session_ended',
      'reviewer.idle_end',
    ]);
  });

  it('accepts the idle end as an action filter', () => {
    expect(auditLogFilterSchema.parse({ action: 'reviewer.idle_end' }).action).toBe(
      'reviewer.idle_end',
    );
  });
});

describe('auditLogPurgeRangeSchema (SA-6)', () => {
  const schema = auditLogPurgeRangeSchema(NOW);

  it('accepts from <= to <= now', () => {
    const parsed = schema.parse({ from: '2026-12-01T00:00:00Z', to: '2026-12-14T12:00:00Z' });
    expect(parsed.to).toEqual(NOW);
  });

  it('names to when it is in the future', () => {
    const result = schema.safeParse({ from: '2026-12-01T00:00:00Z', to: '2026-12-15T00:00:00Z' });
    expect(result.success ? [] : result.error.issues.map((issue) => issue.path)).toEqual([['to']]);
  });

  it('names from when it is after to', () => {
    const result = schema.safeParse({ from: '2026-12-03T00:00:00Z', to: '2026-12-02T00:00:00Z' });
    expect(result.success ? [] : result.error.issues.map((issue) => issue.path)).toEqual([
      ['from'],
    ]);
  });

  it('names both fields when both fail', () => {
    const result = schema.safeParse({ from: '2026-12-20T00:00:00Z', to: '2026-12-15T00:00:00Z' });
    expect(result.success ? [] : result.error.issues.map((issue) => issue.path[0]).sort()).toEqual([
      'from',
      'to',
    ]);
  });

  it('names a missing field', () => {
    const result = schema.safeParse({ from: '2026-12-01T00:00:00Z' });
    expect(result.success ? [] : result.error.issues.map((issue) => issue.path)).toEqual([['to']]);
  });
});
