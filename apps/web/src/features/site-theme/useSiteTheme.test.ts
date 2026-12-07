import { act, renderHook } from '@testing-library/react';

import { SITE_THEME_STORAGE_KEY } from './SiteTheme.rules';
import { useSiteTheme } from './useSiteTheme';

type ChangeListener = (event: { matches: boolean }) => void;
let listeners: ChangeListener[];

function stubDevice(): void {
  listeners = [];
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: (_: string, listener: ChangeListener) => listeners.push(listener),
    removeEventListener: (_: string, listener: ChangeListener) => {
      listeners = listeners.filter((entry) => entry !== listener);
    },
  }));
}

const attribute = () => document.documentElement.getAttribute('data-theme');

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.setAttribute('data-theme', 'site-light');
  stubDevice();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useSiteTheme', () => {
  it('reads the theme from the html attribute after mount', () => {
    document.documentElement.setAttribute('data-theme', 'site-dark');
    const { result } = renderHook(() => useSiteTheme());
    expect(result.current.theme).toBe('dark');
  });

  it('toggles, sets the attribute and stores the choice', async () => {
    const { result } = renderHook(() => useSiteTheme());
    await act(async () => result.current.toggleTheme());
    expect(result.current.theme).toBe('dark');
    expect(attribute()).toBe('site-dark');
    expect(window.localStorage.getItem(SITE_THEME_STORAGE_KEY)).toBe('dark');
    await act(async () => result.current.toggleTheme());
    expect(attribute()).toBe('site-light');
    expect(window.localStorage.getItem(SITE_THEME_STORAGE_KEY)).toBe('light');
  });

  it('keeps the choice for the page view when storage throws', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useSiteTheme());
    await act(async () => result.current.toggleTheme());
    expect(result.current.theme).toBe('dark');
    expect(attribute()).toBe('site-dark');
  });

  it('follows a device change only while no choice is stored', async () => {
    const { result } = renderHook(() => useSiteTheme());
    await act(async () => listeners.forEach((listener) => listener({ matches: true })));
    expect(result.current.theme).toBe('dark');
    expect(attribute()).toBe('site-dark');

    window.localStorage.setItem(SITE_THEME_STORAGE_KEY, 'dark');
    await act(async () => listeners.forEach((listener) => listener({ matches: false })));
    expect(result.current.theme).toBe('dark');
    expect(attribute()).toBe('site-dark');
  });

  it('stops listening on unmount', () => {
    const { unmount } = renderHook(() => useSiteTheme());
    unmount();
    expect(listeners).toHaveLength(0);
  });
});
