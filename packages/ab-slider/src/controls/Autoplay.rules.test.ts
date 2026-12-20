import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createAutoplayTimer,
  MIN_AUTOPLAY_WAIT_MS,
  secondsToIntervalMs,
  type AutoplayClock,
} from './Autoplay.rules';

const INTERVAL_MS = 5000;

describe('createAutoplayTimer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ticks every interval after start', () => {
    const onTick = vi.fn<() => void>();
    const timer = createAutoplayTimer({ intervalMs: INTERVAL_MS, onTick });
    timer.start();
    vi.advanceTimersByTime(INTERVAL_MS * 2);
    expect(onTick).toHaveBeenCalledTimes(2);
    timer.stop();
  });

  it('keeps the remainder on pause, runs it once, then full intervals (criterion 15)', () => {
    const onTick = vi.fn<() => void>();
    const timer = createAutoplayTimer({ intervalMs: INTERVAL_MS, onTick });
    timer.start();
    vi.advanceTimersByTime(3200);
    timer.pause();
    expect(timer.remainingMs).toBe(1800);
    vi.advanceTimersByTime(60_000);
    expect(onTick).not.toHaveBeenCalled();
    timer.resume();
    vi.advanceTimersByTime(1799);
    expect(onTick).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onTick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(INTERVAL_MS - 1);
    expect(onTick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(onTick).toHaveBeenCalledTimes(2);
    timer.stop();
  });

  it('restart waits a full interval again, running or paused', () => {
    const onTick = vi.fn<() => void>();
    const timer = createAutoplayTimer({ intervalMs: INTERVAL_MS, onTick });
    timer.start();
    vi.advanceTimersByTime(4000);
    timer.restart();
    vi.advanceTimersByTime(4999);
    expect(onTick).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onTick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    timer.pause();
    timer.restart();
    expect(timer.remainingMs).toBe(INTERVAL_MS);
    timer.stop();
  });

  it('reports the elapsed fraction for a ring', () => {
    const timer = createAutoplayTimer({ intervalMs: INTERVAL_MS, onTick: vi.fn<() => void>() });
    expect(timer.elapsedFraction()).toBe(0);
    timer.start();
    vi.advanceTimersByTime(2500);
    expect(timer.elapsedFraction()).toBeCloseTo(0.5);
    timer.stop();
  });

  it('never waits zero or below, even when paused after its time is up', () => {
    const now = vi.fn<() => number>().mockReturnValue(0);
    const clock: AutoplayClock = {
      now,
      setTimeout: vi.fn<AutoplayClock['setTimeout']>(),
      clearTimeout: vi.fn<AutoplayClock['clearTimeout']>(),
    };
    const timer = createAutoplayTimer({
      intervalMs: INTERVAL_MS,
      onTick: vi.fn<() => void>(),
      clock,
    });
    timer.start();
    now.mockReturnValue(INTERVAL_MS + 400);
    timer.pause();
    expect(timer.remainingMs).toBe(MIN_AUTOPLAY_WAIT_MS);
    expect(
      createAutoplayTimer({ intervalMs: 0, onTick: vi.fn<() => void>(), clock }).remainingMs,
    ).toBe(MIN_AUTOPLAY_WAIT_MS);
    expect(secondsToIntervalMs(-3)).toBe(MIN_AUTOPLAY_WAIT_MS);
    expect(secondsToIntervalMs(Number.NaN)).toBe(MIN_AUTOPLAY_WAIT_MS);
    expect(secondsToIntervalMs(1.5)).toBe(1500);
  });

  it('does nothing when paused or resumed from the wrong status', () => {
    const onTick = vi.fn<() => void>();
    const timer = createAutoplayTimer({ intervalMs: INTERVAL_MS, onTick });
    timer.pause();
    timer.resume();
    vi.advanceTimersByTime(INTERVAL_MS);
    expect(onTick).not.toHaveBeenCalled();
    expect(timer.status).toBe('stopped');
  });
});
