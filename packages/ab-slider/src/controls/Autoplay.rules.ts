/** Default time between automatic moves, in seconds (AS-33). */
export const DEFAULT_AUTOPLAY_INTERVAL_S = 5;

/** Wait after the last pause cause ends before the progress rings run again, in milliseconds (AS-32). */
export const DEFAULT_RESUME_DELAY_MS = 2000;

/** Shortest period or remainder the timer ever waits, so it never runs at zero or below (B17). */
export const MIN_AUTOPLAY_WAIT_MS = 1;

const MS_PER_SECOND = 1000;

/** Time source of the timer; tests pass a fake one, the default reads the global timers when called. */
export interface AutoplayClock {
  now(): number;
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemClock: AutoplayClock = {
  now: () => Date.now(),
  setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type AutoplayTimerStatus = 'stopped' | 'running' | 'paused';

export interface AutoplayTimerOptions {
  intervalMs: number;
  onTick: () => void;
  clock?: AutoplayClock;
}

/** The one pausable interval timer (AS-33); the autoplay hook and the progress rings share it. */
export interface AutoplayTimer {
  readonly status: AutoplayTimerStatus;
  readonly remainingMs: number;
  /** Starts a full interval from `stopped`; does nothing otherwise. */
  start(): void;
  /** Keeps the exact remaining time. */
  pause(): void;
  /** Runs the remainder once, then full intervals. */
  resume(): void;
  /** A slide changed: the next tick waits a full interval, running or paused. */
  restart(): void;
  stop(): void;
  /** Share of the current interval already elapsed, from 0 to 1, for a ring. */
  elapsedFraction(): number;
}

export function secondsToIntervalMs(intervalS: number): number {
  return Math.max(MIN_AUTOPLAY_WAIT_MS, Math.round(intervalS * MS_PER_SECOND) || 0);
}

export function createAutoplayTimer(options: AutoplayTimerOptions): AutoplayTimer {
  const { onTick, clock = systemClock } = options;
  const intervalMs = Math.max(MIN_AUTOPLAY_WAIT_MS, options.intervalMs || 0);
  let status: AutoplayTimerStatus = 'stopped';
  let remainingMs = intervalMs;
  let runStartedAt = 0;
  let handle: unknown;

  function clearPending(): void {
    if (handle !== undefined) clock.clearTimeout(handle);
    handle = undefined;
  }

  function remainingNow(): number {
    const left = remainingMs - (clock.now() - runStartedAt);
    return Math.max(MIN_AUTOPLAY_WAIT_MS, Math.min(intervalMs, left));
  }

  function schedule(waitMs: number): void {
    clearPending();
    remainingMs = Math.max(MIN_AUTOPLAY_WAIT_MS, waitMs);
    runStartedAt = clock.now();
    handle = clock.setTimeout(handleFire, remainingMs);
  }

  function handleFire(): void {
    handle = undefined;
    schedule(intervalMs);
    onTick();
  }

  return {
    get status() {
      return status;
    },
    get remainingMs() {
      return status === 'running' ? remainingNow() : remainingMs;
    },
    start() {
      if (status !== 'stopped') return;
      status = 'running';
      schedule(intervalMs);
    },
    pause() {
      if (status !== 'running') return;
      remainingMs = remainingNow();
      clearPending();
      status = 'paused';
    },
    resume() {
      if (status !== 'paused') return;
      status = 'running';
      schedule(remainingMs);
    },
    restart() {
      if (status === 'running') schedule(intervalMs);
      else if (status === 'paused') remainingMs = intervalMs;
    },
    stop() {
      clearPending();
      status = 'stopped';
      remainingMs = intervalMs;
    },
    elapsedFraction() {
      const left = status === 'stopped' ? intervalMs : this.remainingMs;
      return Math.min(1, Math.max(0, 1 - left / intervalMs));
    },
  };
}
