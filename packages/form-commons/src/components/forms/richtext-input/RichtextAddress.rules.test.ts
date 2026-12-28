import { RICHTEXT_URL_MAX_LENGTH } from '@/constants/Richtext.constants';

import { checkExternalImageAddress, checkLinkAddress } from './RichtextAddress.rules';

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

describe('checkExternalImageAddress', () => {
  it.each([
    'https://cdn.example/a.png',
    'https://cdn.example/a.png?x=1#y',
    'https://cdn.example:8443/a.png',
  ])('keeps %s as written', (input) => {
    expect(checkExternalImageAddress(input)).toEqual({ ok: true, address: input });
  });

  it.each([
    ['HTTPS://cdn.example/a.png', 'https://cdn.example/a.png'],
    ['https://CDN.EXAMPLE/a.png', 'https://cdn.example/a.png'],
    ['https://cdn.example:443/a.png', 'https://cdn.example/a.png'],
    ['https://cdn.example', 'https://cdn.example/'],
    ['https://cdn.example?x=1', 'https://cdn.example/?x=1'],
    ['https://bücher.example/a.png', 'https://xn--bcher-kva.example/a.png'],
    ['HTTPS://Cdn.example/a.png?x=1#y', 'https://cdn.example/a.png?x=1#y'],
  ])('stores %s as %s', (input, stored) => {
    expect(checkExternalImageAddress(input)).toEqual({ ok: true, address: stored });
    expect(stored.startsWith(`${new URL(stored).origin}/`)).toBe(true);
  });

  it('rejects an address made too long only by its ASCII host form', () => {
    const prefix = 'https://bücher.example/';
    const input = prefix + 'x'.repeat(RICHTEXT_URL_MAX_LENGTH - prefix.length);
    expect(input).toHaveLength(RICHTEXT_URL_MAX_LENGTH);
    expect(checkExternalImageAddress(input)).toEqual({ ok: false, error: 'too-long' });
  });

  it('trims the address and never adds a scheme', () => {
    expect(checkExternalImageAddress('  https://cdn.example/a.png ')).toEqual({
      ok: true,
      address: 'https://cdn.example/a.png',
    });
    expect(checkExternalImageAddress('cdn.example/a.png')).toEqual({
      ok: false,
      error: 'not-accepted',
    });
  });

  it.each([
    'http://cdn.example/a.png',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    'mailto:a@b.example',
    '//cdn.example/a.png',
    'https:host',
    'https:/host',
    'https:///x',
    'https://',
    'https://user@cdn.example/a.png',
    'https://user:pw@cdn.example/a.png',
    'https://a%40b@cdn.example/a.png',
    'https://@cdn.example/a.png',
    'https:\\\\cdn.example\\a.png',
    'https://cdn.example\\a.png',
    'https://cdn.example:65536/a.png',
    'https://cdn .example/a.png',
    'https://cdn.example/a.png\u0000',
  ])('rejects %j as not accepted', (input) => {
    expect(checkExternalImageAddress(input)).toEqual({ ok: false, error: 'not-accepted' });
  });

  it('rejects an empty address', () => {
    expect(checkExternalImageAddress('  ')).toEqual({ ok: false, error: 'empty' });
  });

  it('accepts exactly the longest address and rejects one character more', () => {
    const prefix = 'https://a.co/';
    const atCap = prefix + 'x'.repeat(RICHTEXT_URL_MAX_LENGTH - prefix.length);
    expect(checkExternalImageAddress(atCap)).toMatchObject({ ok: true });
    expect(checkExternalImageAddress(`${atCap}x`)).toEqual({ ok: false, error: 'too-long' });
  });
});
