import { browserOf } from './UserAgent.rules';

const CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const EDGE_WIN = `${CHROME_WIN} Edg/126.0.2592.81`;
const OPERA_WIN = `${CHROME_WIN} OPR/111.0.0.0`;
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0';
const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const SAFARI_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

describe('browserOf (SA-14)', () => {
  it.each([
    [CHROME_WIN, { name: 'Chrome', version: '126.0.0.0', os: 'Windows' }],
    [EDGE_WIN, { name: 'Edge', version: '126.0.2592.81', os: 'Windows' }],
    [OPERA_WIN, { name: 'Opera', version: '111.0.0.0', os: 'Windows' }],
    [FIREFOX_LINUX, { name: 'Firefox', version: '127.0', os: 'Linux' }],
    [SAFARI_MAC, { name: 'Safari', version: '17.5', os: 'macOS' }],
    [SAFARI_IOS, { name: 'Safari', version: '17.5', os: 'iOS' }],
    [CHROME_ANDROID, { name: 'Chrome', version: '126.0.0.0', os: 'Android' }],
  ])('reads %s', (userAgent, expected) => {
    expect(browserOf(userAgent)).toEqual(expected);
  });

  it('answers Other for a client that no rule names', () => {
    expect(browserOf('curl/8.4.0')).toEqual({ name: 'Other', version: null, os: 'Other' });
  });

  it('answers null without a user agent', () => {
    expect(browserOf(null)).toBeNull();
    expect(browserOf('')).toBeNull();
  });
});
