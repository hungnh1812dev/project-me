import {
  DEFAULT_THEME_ATTRIBUTE,
  parseStoredTheme,
  resolveSiteTheme,
  SITE_THEME_STORAGE_KEY,
  THEME_BOOT_SCRIPT,
} from './SiteTheme.rules';

/** The window the inline script runs in: the jsdom window behind the test globals. */
const scriptWindow = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window;

type Device = 'light' | 'dark';
/** A stored value; the string 'throws' makes the storage read throw. */
type Stored = string | null;

function runBootScript(stored: Stored, device: Device): string | null {
  document.documentElement.removeAttribute('data-theme');
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key) => {
    if (key !== SITE_THEME_STORAGE_KEY) return null;
    if (stored === 'throws') throw new Error('blocked');
    return stored;
  });
  Object.defineProperty(scriptWindow, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({ matches: device === 'dark', media: query }),
  });
  const script = document.createElement('script');
  script.textContent = THEME_BOOT_SCRIPT;
  document.head.appendChild(script);
  script.remove();
  return document.documentElement.getAttribute('data-theme');
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(scriptWindow, 'matchMedia');
});

describe('THEME_BOOT_SCRIPT', () => {
  const cases: [Stored, Device, string][] = [
    [null, 'light', 'site-light'],
    [null, 'dark', 'site-dark'],
    ['light', 'light', 'site-light'],
    ['light', 'dark', 'site-light'],
    ['dark', 'light', 'site-dark'],
    ['dark', 'dark', 'site-dark'],
    ['purple', 'light', 'site-light'],
    ['purple', 'dark', 'site-dark'],
    ['throws', 'light', 'site-light'],
    ['throws', 'dark', 'site-dark'],
  ];
  it.each(cases)('stored %s, device %s sets %s', (stored, device, expected) => {
    expect(runBootScript(stored, device)).toBe(expected);
  });

  it('is built from the shared constants', () => {
    expect(THEME_BOOT_SCRIPT).toContain(`"${SITE_THEME_STORAGE_KEY}"`);
    expect(DEFAULT_THEME_ATTRIBUTE).toBe('site-light');
  });
});

describe('parseStoredTheme', () => {
  it.each([
    ['light', 'light'],
    ['dark', 'dark'],
    [null, null],
    ['', null],
    ['Dark', null],
    ['site-dark', null],
  ])('%j gives %j', (raw, expected) => {
    expect(parseStoredTheme(raw)).toBe(expected);
  });
});

describe('resolveSiteTheme', () => {
  it.each([
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    [null, true, 'dark'],
    [null, false, 'light'],
  ] as const)('stored %s, prefersDark %s gives %s', (stored, prefersDark, expected) => {
    expect(resolveSiteTheme(stored, prefersDark)).toBe(expected);
  });
});
