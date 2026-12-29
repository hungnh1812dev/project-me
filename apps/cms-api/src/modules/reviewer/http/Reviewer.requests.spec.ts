import { REVIEWER_VISITOR_ROLES } from '../domain/Reviewer.constants';
import { createReviewerSessionSchema } from './Reviewer.requests';

const VALID = {
  visitorRole: 'recruiter',
  note: '<p>Hiring for a platform team</p>',
  turnstileToken: 't',
};

describe('createReviewerSessionSchema', () => {
  it('keeps the sanitised note', () => {
    const parsed = createReviewerSessionSchema.parse({
      ...VALID,
      note: '<p onclick="x()">Hi <script>alert(1)</script><a href="javascript:x">there</a></p>',
    });
    expect(parsed.note).toBe('<p>Hi there</p>');
  });

  it.each(REVIEWER_VISITOR_ROLES)('accepts the visitor role %s', (visitorRole) => {
    expect(createReviewerSessionSchema.parse({ ...VALID, visitorRole }).visitorRole).toBe(
      visitorRole,
    );
  });

  it.each([
    ['a missing note', undefined],
    ['an empty note', ''],
    ['a note without text', '<p> </p>'],
    ['a note of markup only', '<script>alert(1)</script>'],
  ])('reads %s as null', (_name, note) => {
    expect(createReviewerSessionSchema.parse({ ...VALID, note }).note).toBeNull();
  });

  it('accepts a body without the note key', () => {
    const { note: _note, ...body } = VALID;
    expect(createReviewerSessionSchema.parse(body)).toEqual({ ...body, note: null });
  });

  it('requires the visitor role and reports it under its field', () => {
    const { visitorRole: _visitorRole, ...body } = VALID;
    const result = createReviewerSessionSchema.safeParse(body);
    expect(result.success ? undefined : result.error.issues[0]?.path).toEqual(['visitorRole']);
  });

  it.each([
    ['text too long', { note: `<p>${'a'.repeat(501)}</p>` }],
    ['markup too long', { note: 'a'.repeat(2001) }],
    ['free-text visitor role of the old form', { visitorRole: 'Recruiter' }],
    ['empty visitor role', { visitorRole: '' }],
    ['null visitor role', { visitorRole: null }],
    ['notes of the old form', { notes: 'hi' }],
    ['unknown key', { extra: 1 }],
    ['non-string note', { note: 5 }],
    ['null note', { note: null }],
    ['NUL in note', { note: '<p>a\u0000b</p>' }],
    ['lone surrogate in note', { note: '<p>a\ud800b</p>' }],
    ['role key', { role: 'owner' }],
  ])('rejects %s', (_name, patch) => {
    expect(createReviewerSessionSchema.safeParse({ ...VALID, ...patch }).success).toBe(false);
  });

  it('reports a refused note under its field', () => {
    const result = createReviewerSessionSchema.safeParse({
      ...VALID,
      note: `<p>${'a'.repeat(501)}</p>`,
    });
    expect(result.success ? undefined : result.error.issues[0]?.path).toEqual(['note']);
  });

  it('refuses a __proto__ key as an unknown key, never throwing', () => {
    const body: unknown = JSON.parse(
      '{"visitorRole":"recruiter","note":"<p>hi</p>","turnstileToken":"t","__proto__":{"role":"owner"}}',
    );
    expect(createReviewerSessionSchema.safeParse(body).success).toBe(false);
  });

  it('reports a non-string note under its field', () => {
    const result = createReviewerSessionSchema.safeParse({ ...VALID, note: 5 });
    expect(result.success ? undefined : result.error.issues[0]?.path).toEqual(['note']);
  });

  it('requires the Turnstile token', () => {
    const { turnstileToken: _token, ...body } = VALID;
    expect(createReviewerSessionSchema.safeParse(body).success).toBe(false);
  });
});
