import { createReviewerSessionSchema } from './Reviewer.requests';

const VALID = { note: '<p>Hiring for a platform team</p>', turnstileToken: 't' };

describe('createReviewerSessionSchema', () => {
  it('keeps the sanitised note', () => {
    const parsed = createReviewerSessionSchema.parse({
      ...VALID,
      note: '<p onclick="x()">Hi <script>alert(1)</script><a href="javascript:x">there</a></p>',
    });
    expect(parsed.note).toBe('<p>Hi there</p>');
  });

  it.each([
    ['empty text', { note: '<p> </p>' }],
    ['markup only', { note: '<script>alert(1)</script>' }],
    ['text too long', { note: `<p>${'a'.repeat(501)}</p>` }],
    ['markup too long', { note: 'a'.repeat(2001) }],
    ['visitor role of the old form', { visitorRole: 'Recruiter' }],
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
    const result = createReviewerSessionSchema.safeParse({ ...VALID, note: '<p></p>' });
    expect(result.success ? undefined : result.error.issues[0]?.path).toEqual(['note']);
  });

  it('refuses a __proto__ key as an unknown key, never throwing', () => {
    const body: unknown = JSON.parse(
      '{"note":"<p>hi</p>","turnstileToken":"t","__proto__":{"role":"owner"}}',
    );
    expect(createReviewerSessionSchema.safeParse(body).success).toBe(false);
  });

  it('reports a non-string note under its field', () => {
    const result = createReviewerSessionSchema.safeParse({ ...VALID, note: 5 });
    expect(result.success ? undefined : result.error.issues[0]?.path).toEqual(['note']);
  });

  it('requires the Turnstile token', () => {
    expect(createReviewerSessionSchema.safeParse({ note: VALID.note }).success).toBe(false);
  });
});
