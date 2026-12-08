import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CONSENT_MAX_AGE_DAYS,
  CONSENT_STORAGE_KEY,
  readStoredChoice,
  useConsentChoice,
} from './useConsentChoice';

const NOW = new Date('2026-12-07T10:00:00.000Z');
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function store(value: unknown) {
  window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(value));
}

function readStored(): { choice: string; decidedAt: string } {
  return JSON.parse(window.localStorage.getItem(CONSENT_STORAGE_KEY) ?? '{}') as {
    choice: string;
    decidedAt: string;
  };
}

function daysAgo(days: number) {
  return new Date(NOW.getTime() - days * MS_PER_DAY).toISOString();
}

describe('readStoredChoice', () => {
  beforeEach(() => window.localStorage.clear());

  it('is null with nothing stored', () => {
    expect(readStoredChoice(NOW)).toBeNull();
  });

  it.each(['granted', 'denied'] as const)('reads a fresh %s', (choice) => {
    store({ choice, decidedAt: daysAgo(1) });
    expect(readStoredChoice(NOW)).toBe(choice);
  });

  it('keeps a choice exactly at the maximum age and drops one a day older', () => {
    store({ choice: 'granted', decidedAt: daysAgo(CONSENT_MAX_AGE_DAYS) });
    expect(readStoredChoice(NOW)).toBe('granted');
    store({ choice: 'granted', decidedAt: daysAgo(CONSENT_MAX_AGE_DAYS + 1) });
    expect(readStoredChoice(NOW)).toBeNull();
  });

  it('drops a future-dated choice', () => {
    store({ choice: 'granted', decidedAt: daysAgo(-1) });
    expect(readStoredChoice(NOW)).toBeNull();
  });

  it.each([
    ['unknown choice', { choice: 'maybe', decidedAt: daysAgo(1) }],
    ['missing date', { choice: 'granted' }],
    ['unparsable date', { choice: 'granted', decidedAt: 'yesterday' }],
    ['a bare string', 'granted'],
  ])('drops %s', (_label, value) => {
    store(value);
    expect(readStoredChoice(NOW)).toBeNull();
  });

  it('drops unreadable JSON', () => {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, '{not json');
    expect(readStoredChoice(NOW)).toBeNull();
  });

  it('is null when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readStoredChoice(NOW)).toBeNull();
    vi.restoreAllMocks();
  });
});

describe('useConsentChoice', () => {
  const reload = vi.fn<() => void>();

  beforeEach(() => {
    window.localStorage.clear();
    reload.mockClear();
    vi.stubGlobal('location', { hostname: 'www.example.com', reload });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens the banner after mount when no choice is stored', () => {
    const { result } = renderHook(() => useConsentChoice());
    expect(result.current.choice).toBeNull();
    expect(result.current.isBannerOpen).toBe(true);
  });

  it('stores the accepted choice with its time', () => {
    const { result } = renderHook(() => useConsentChoice());
    act(() => result.current.accept());
    expect(result.current.choice).toBe('granted');
    expect(result.current.isBannerOpen).toBe(false);
    const stored = readStored();
    expect(stored.choice).toBe('granted');
    expect(Number.isNaN(Date.parse(stored.decidedAt))).toBe(false);
  });

  it('stores a first rejection without a reload', () => {
    const { result } = renderHook(() => useConsentChoice());
    act(() => result.current.reject());
    expect(result.current.choice).toBe('denied');
    expect(readStored().choice).toBe('denied');
    expect(reload).not.toHaveBeenCalled();
  });

  it('shows the banner again for a broken stored value', () => {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, 'broken');
    const { result } = renderHook(() => useConsentChoice());
    expect(result.current.isBannerOpen).toBe(true);
  });

  it('reopens the banner after a choice and keeps the choice', () => {
    store({ choice: 'denied', decidedAt: new Date().toISOString() });
    const { result } = renderHook(() => useConsentChoice());
    expect(result.current.isBannerOpen).toBe(false);
    act(() => result.current.reopen());
    expect(result.current.isBannerOpen).toBe(true);
    expect(result.current.choice).toBe('denied');
  });

  it('keeps the choice in memory when storage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useConsentChoice());
    act(() => result.current.accept());
    expect(result.current.choice).toBe('granted');
  });

  it('withdraws: deletes _ga cookies only, stores denied and reloads', () => {
    store({ choice: 'granted', decidedAt: new Date().toISOString() });
    const writes: string[] = [];
    vi.spyOn(document, 'cookie', 'get').mockReturnValue('_ga=1; _ga_ABC=2; session=3');
    vi.spyOn(document, 'cookie', 'set').mockImplementation((value) => {
      writes.push(value);
    });
    const { result } = renderHook(() => useConsentChoice());
    act(() => result.current.reject());

    const deletedNames = new Set(writes.map((write) => write.split('=')[0]));
    expect(deletedNames).toEqual(new Set(['_ga', '_ga_ABC']));
    expect(writes.some((write) => write.includes('domain=www.example.com'))).toBe(true);
    expect(writes.some((write) => write.includes('domain=example.com'))).toBe(true);
    expect(readStored().choice).toBe('denied');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('shares one choice and one reopen flag between two callers', () => {
    window.localStorage.clear();
    const first = renderHook(() => useConsentChoice());
    const second = renderHook(() => useConsentChoice());
    expect(second.result.current.choice).toBeNull();
    act(() => first.result.current.accept());
    expect(second.result.current.choice).toBe('granted');
    expect(second.result.current.isBannerOpen).toBe(false);
    act(() => second.result.current.reopen());
    expect(first.result.current.isBannerOpen).toBe(true);
  });
});
