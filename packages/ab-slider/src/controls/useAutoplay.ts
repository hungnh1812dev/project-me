import { useCallback, useEffect, useState } from 'react';

import { prefersReducedMotion, type Slider } from '../engine';
import {
  createAutoplayTimer,
  DEFAULT_AUTOPLAY_INTERVAL_S,
  secondsToIntervalMs,
} from './Autoplay.rules';

export interface UseAutoplayOptions {
  intervalS?: number;
  /** Whether autoplay is on at mount; under reduced motion it stays off until `play()` (AS-15). */
  playing?: boolean;
  pauseOnHover?: boolean;
  pauseOnFocus?: boolean;
}

export interface Autoplay {
  isPlaying: boolean;
  play: () => void;
  pause: () => void;
  toggle: () => void;
}

/** Moves the slider next every `intervalS`; any slide change restarts the full interval (AS-33). */
export function useAutoplay(
  slider: Slider | undefined,
  options: UseAutoplayOptions = {},
): Autoplay {
  const {
    intervalS = DEFAULT_AUTOPLAY_INTERVAL_S,
    playing = true,
    pauseOnHover = false,
    pauseOnFocus = false,
  } = options;
  const [isPlaying, setIsPlaying] = useState(() => playing && !prefersReducedMotion());
  const intervalMs = secondsToIntervalMs(intervalS);

  useEffect(() => {
    if (!slider || !isPlaying) return undefined;
    const timer = createAutoplayTimer({ intervalMs, onTick: () => slider.slideNext() });
    let isHovered = false;
    let isFocused = false;

    const isEndReached = () => !slider.settings.isLoop && slider.state.isAtEnd;
    const isHeld = () =>
      document.hidden ||
      !slider.state.isActive ||
      (pauseOnHover && isHovered) ||
      (pauseOnFocus && isFocused);
    const sync = () => {
      if (isEndReached()) {
        timer.stop();
        return;
      }
      timer.start();
      if (isHeld()) timer.pause();
      else timer.resume();
    };
    const handleChange = () => {
      timer.restart();
      sync();
    };
    const setHovered = (value: boolean) => () => {
      isHovered = value;
      sync();
    };
    const setFocused = (value: boolean) => () => {
      isFocused = value;
      sync();
    };
    const handleEnter = setHovered(true);
    const handleLeave = setHovered(false);
    const handleFocusIn = setFocused(true);
    const handleFocusOut = setFocused(false);

    const { root } = slider;
    const unsubscribers = [
      slider.on('change', handleChange),
      slider.on('activeChange', sync),
      slider.on('resize', sync),
    ];
    document.addEventListener('visibilitychange', sync);
    root.addEventListener('mouseenter', handleEnter);
    root.addEventListener('mouseleave', handleLeave);
    root.addEventListener('focusin', handleFocusIn);
    root.addEventListener('focusout', handleFocusOut);
    sync();

    return () => {
      timer.stop();
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      document.removeEventListener('visibilitychange', sync);
      root.removeEventListener('mouseenter', handleEnter);
      root.removeEventListener('mouseleave', handleLeave);
      root.removeEventListener('focusin', handleFocusIn);
      root.removeEventListener('focusout', handleFocusOut);
    };
  }, [slider, isPlaying, intervalMs, pauseOnHover, pauseOnFocus]);

  const play = useCallback(() => setIsPlaying(true), []);
  const pause = useCallback(() => setIsPlaying(false), []);
  const toggle = useCallback(() => setIsPlaying((current) => !current), []);
  return { isPlaying, play, pause, toggle };
}
