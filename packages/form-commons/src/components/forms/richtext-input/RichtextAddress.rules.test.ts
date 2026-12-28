import { RICHTEXT_URL_MAX_LENGTH } from '@/constants/Richtext.constants';

import { checkLinkAddress } from './RichtextAddress.rules';

describe('checkLinkAddress', () => {
  it.each([
    'http://example.com/a',
    'https://example.com/a?b=1#c',
    'mailto:me@example.com',
    'tel:+84123456789',
    'HTTPS://Example.com',
    'MailTo:me@example.com',
    'TEL:123',
  ])('keeps %s as written', (input) => {
    expect(checkLinkAddress(input)).toEqual({ ok: true, address: input, schemeAdded: false });
  });

  it('trims the address', () => {
    expect(checkLinkAddress('  https://example.com  ')).toEqual({
      ok: true,
      address: 'https://example.com',
      schemeAdded: false,
    });
  });

  it('puts https:// in front of an address with no scheme', () => {
    expect(checkLinkAddress('example.com/x')).toEqual({
      ok: true,
      address: 'https://example.com/x',
      schemeAdded: true,
    });
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    '   javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,x',
    'ftp://example.com',
    '//example.com',
    'my page',
    'example.com\u0000',
    'example.com\u0007',
  ])('rejects %j as not accepted', (input) => {
    expect(checkLinkAddress(input)).toEqual({ ok: false, error: 'not-accepted' });
  });

  it('rejects an empty address', () => {
    expect(checkLinkAddress('')).toEqual({ ok: false, error: 'empty' });
    expect(checkLinkAddress('   ')).toEqual({ ok: false, error: 'empty' });
  });

  it('accepts exactly the longest address and rejects one character more', () => {
    const prefix = 'https://a.co/';
    const atCap = prefix + 'x'.repeat(RICHTEXT_URL_MAX_LENGTH - prefix.length);
    expect(checkLinkAddress(atCap)).toMatchObject({ ok: true });
    expect(checkLinkAddress(`${atCap}x`)).toEqual({ ok: false, error: 'too-long' });
  });
});
