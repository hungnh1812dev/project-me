'use client';

import { useCallback, useEffect, useState } from 'react';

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

/**
 * The visitor's analytics choice. `choice` is `null` until a valid one is read after mount.
 * `isBannerOpen` is true only after mount, with no choice or after `reopen`.
 */
export function useConsentChoice() {
  const [choice, setChoice] = useState<ConsentChoice | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isReopened, setIsReopened] = useState(false);

  useEffect(() => {
    // The server renders no choice; the browser's storage is read once after mount.
    const stored = readStoredChoice();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChoice(stored);
    setIsReady(true);
    // The container of the page before a withdrawal can write its cookies again while that page unloads.
    if (stored === 'denied') deleteAnalyticsCookies();
  }, []);

  const accept = useCallback(() => {
    storeChoice('granted');
    setChoice('granted');
    setIsReopened(false);
  }, []);

  const reject = useCallback(() => {
    const wasGranted = choice === 'granted';
    storeChoice('denied');
    setChoice('denied');
    setIsReopened(false);
    if (wasGranted) {
      // A loaded container cannot be unloaded: clear its cookies and start the page clean.
      deleteAnalyticsCookies();
      window.location.reload();
    }
  }, [choice]);

  const reopen = useCallback(() => setIsReopened(true), []);

  return {
    choice,
    isBannerOpen: isReady && (choice === null || isReopened),
    accept,
    reject,
    reopen,
  };
}
