import { REVIEWER_NOTE_ISSUES, sanitizeReviewerNote } from './ReviewerNote.rules';

function htmlOf(input: string): string | null | undefined {
  const note = sanitizeReviewerNote(input);
  return note.isValid ? note.html : undefined;
}

describe('sanitizeReviewerNote', () => {
  it('keeps the allowlisted tags without attributes', () => {
    const html = '<p>a <strong>b</strong> <em>c</em><br></p><ul><li>x</li></ul><ol><li>y</li></ol>';
    expect(htmlOf(html)).toBe(
      '<p>a <strong>b</strong> <em>c</em><br /></p><ul><li>x</li></ul><ol><li>y</li></ol>',
    );
  });

  it.each([
    ['script', '<p>ok</p><script>alert(1)</script>', '<p>ok</p>'],
    ['event handler', '<p onmouseover="x()" style="color:red" class="a">ok</p>', '<p>ok</p>'],
    ['link', '<p><a href="https://example.com">ok</a></p>', '<p>ok</p>'],
    ['javascript scheme', '<p><a href="javascript:alert(1)">ok</a></p>', '<p>ok</p>'],
    ['image', '<p>ok<img src="x" onerror="x()"></p>', '<p>ok</p>'],
    ['iframe', '<p>ok</p><iframe src="//evil"></iframe>', '<p>ok</p>'],
    ['heading', '<h1>ok</h1>', 'ok'],
    ['style', '<p>ok</p><style>p{color:red}</style>', '<p>ok</p>'],
    ['svg with onload', '<p>ok</p><svg onload="x()"><circle/></svg>', '<p>ok</p>'],
    ['data url', '<p><a href="data:text/html,<script>x()</script>">ok</a></p>', '<p>ok</p>'],
    ['entity-encoded javascript', '<p><a href="&#106;avascript:x()">ok</a></p>', '<p>ok</p>'],
    ['html comment', '<p>ok<!-- <script>x()</script> --></p>', '<p>ok</p>'],
    [
      'nested tag trick',
      '<p>ok</p><scr<script>ipt>x()</scr</script>ipt>',
      '<p>ok</p>ipt&gt;x()ipt&gt;',
    ],
    [
      'escaped markup',
      '<p>&lt;script&gt;x&lt;/script&gt;</p>',
      '<p>&lt;script&gt;x&lt;/script&gt;</p>',
    ],
  ])('removes %s', (_name, input, expected) => {
    const html = htmlOf(input);
    expect(html).toBe(expected);
    expect(html && htmlOf(html)).toBe(html);
  });

  it.each([
    ['nothing', ''],
    ['no text', '<p></p>'],
    ['only spaces', '<p>&nbsp; </p><br>'],
    ['only a script', '<script>alert(1)</script>'],
  ])('reads %s as no note', (_name, input) => {
    expect(sanitizeReviewerNote(input)).toEqual({ isValid: true, html: null });
  });

  it('refuses text over 500 characters', () => {
    expect(sanitizeReviewerNote(`<p>${'a'.repeat(501)}</p>`)).toEqual({
      isValid: false,
      issue: REVIEWER_NOTE_ISSUES.TEXT_TOO_LONG,
    });
  });

  it('accepts exactly 500 characters of text', () => {
    expect(sanitizeReviewerNote(`<p>${'a'.repeat(500)}</p>`).isValid).toBe(true);
  });

  it('counts escaped characters as one', () => {
    expect(sanitizeReviewerNote(`<p>${'&amp;'.repeat(390)}</p>`).isValid).toBe(true);
  });

  it('refuses markup over 2,000 characters even with short text', () => {
    const tags = '<strong>a</strong>'.repeat(120);
    expect(sanitizeReviewerNote(`<p>${tags}</p>`)).toEqual({
      isValid: false,
      issue: REVIEWER_NOTE_ISSUES.HTML_TOO_LONG,
    });
  });
});
