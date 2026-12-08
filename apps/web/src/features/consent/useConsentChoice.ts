'use client';

import { useSyncExternalStore } from 'react';

export type ConsentChoice = 'granted' | 'denied';

/** Where the choice is kept in the browser. */
export const CONSENT_STORAGE_KEY = 'abyss_consent';
export const CONSENT_MAX_AGE_DAYS = 365;
/** Every cookie the analytics tag sets starts with this (`_ga`, `_ga_<id>`). */
export const ANALYTICS_COOKIE_PREFIX = '_ga';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const EXPIRED_COOKIE_DATE = 'Thu, 01 Jan 1970 00:00:00 GMT';

function isConsentChoice(value: unknown): value is ConsentChoice {
  return value === 'granted' || value === 'denied';
}

/** The stored choice, or `null` when none is stored, or it is unreadable, unknown, future-dated or too old. */
export function readStoredChoice(now: Date = new Date()): ConsentChoice | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (raw === null) return null;
    const stored: unknown = JSON.parse(raw);
    if (typeof stored !== 'object' || stored === null) return null;
    const { choice, decidedAt } = stored as Record<string, unknown>;
    if (!isConsentChoice(choice) || typeof decidedAt !== 'string') return null;
    const ageMs = now.getTime() - new Date(decidedAt).getTime();
    if (Number.isNaN(ageMs) || ageMs < 0 || ageMs > CONSENT_MAX_AGE_DAYS * MS_PER_DAY) return null;
    return choice;
  } catch {
    return null;
  }
}

function storeChoice(choice: ConsentChoice): void {
  try {
    window.localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify({ choice, decidedAt: new Date().toISOString() }),
    );
  } catch {
    // Storage is unavailable (private mode): the choice holds for this page view only.
  }
}

/** The current host and each parent domain that can hold a cookie (`a.b.com` gives `a.b.com`, `b.com`). */
function cookieDomains(hostname: string): string[] {
  const labels = hostname.split('.');
  const holderCount = Math.max(labels.length - 1, 1);
  return Array.from({ length: holderCount }, (_, start) => labels.slice(start).join('.'));
}

function deleteAnalyticsCookies(): void {
  const names = document.cookie
    .split(';')
    .map((entry) => entry.split('=')[0]?.trim() ?? '')
    .filter((name) => name.startsWith(ANALYTICS_COOKIE_PREFIX));
  const domains = cookieDomains(window.location.hostname);
  for (const name of names) {
    for (const domain of domains) {
      document.cookie = `${name}=; expires=${EXPIRED_COOKIE_DATE}; path=/; domain=${domain}`;
    }
    document.cookie = `${name}=; expires=${EXPIRED_COOKIE_DATE}; path=/`;
  }
}

interface ConsentState {
  choice: ConsentChoice | null;
  isReady: boolean;
  isReopened: boolean;
}

const SERVER_STATE: ConsentState = { choice: null, isReady: false, isReopened: false };

// One choice and one reopen flag per page: the banner and the footer button read the same store.
let state: ConsentState = SERVER_STATE;
const listeners = new Set<() => void>();

function setState(next: ConsentState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    // The server renders no choice; the browser's storage is read once after the first mount.
    const stored = readStoredChoice();
    state = { choice: stored, isReady: true, isReopened: false };
    // The container of the page before a withdrawal can write its cookies again while that page unloads.
    if (stored === 'denied') deleteAnalyticsCookies();
  }
  listeners.add(listener);
  listener();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) state = SERVER_STATE;
  };
}

const getSnapshot = () => state;
const getServerSnapshot = () => SERVER_STATE;

function accept(): void {
  storeChoice('granted');
  setState({ choice: 'granted', isReady: true, isReopened: false });
}

function reject(): void {
  const wasGranted = state.choice === 'granted';
  storeChoice('denied');
  setState({ choice: 'denied', isReady: true, isReopened: false });
  if (wasGranted) {
    // A loaded container cannot be unloaded: clear its cookies and start the page clean.
    deleteAnalyticsCookies();
    window.location.reload();
  }
}

function reopen(): void {
  setState({ ...state, isReopened: true });
}

/**
 * The visitor's analytics choice, shared by every caller on the page. `choice` is `null` until
 * a valid one is read after mount. `isBannerOpen` is true only after mount, with no choice or
 * after `reopen`.
 */
export function useConsentChoice() {
  const { choice, isReady, isReopened } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  return {
    choice,
    isBannerOpen: isReady && (choice === null || isReopened),
    accept,
    reject,
    reopen,
  };
}
