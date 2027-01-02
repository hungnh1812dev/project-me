import { useEffect, useSyncExternalStore, type ReactNode } from 'react';

import { DEFAULT_LABELS, type Labels, type Slider } from '../engine';
import type { Autoplay } from './useAutoplay';

export interface AutoplayIndicatorProps {
  slider: Slider | undefined;
  autoplay: Autoplay;
  /** Draws the icon for the current state (AS-34). */
  icon: (isPlaying: boolean) => ReactNode;
  labels?: Partial<Pick<Labels, 'play' | 'pause'>>;
  className?: string;
}

const INTERACTIVE_TARGET = 'button, a, input, textarea, select, [contenteditable]';

function noop(): void {}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE_TARGET) !== null;
}

/**
 * Shows while the slider has keyboard focus; Space inside that slider toggles autoplay (AS-34).
 * The button never takes the focus: it may stand outside the slider, and would vanish as it got it.
 */
export function AutoplayIndicator({
  slider,
  autoplay,
  icon,
  labels,
  className,
}: AutoplayIndicatorProps) {
  const { isPlaying, toggle } = autoplay;
  const isKeyboardFocused = useSyncExternalStore(
    (notify) => slider?.on('keyboardFocusChange', () => notify()) ?? noop,
    () => slider?.state.isKeyboardFocused ?? false,
  );

  useEffect(() => {
    if (!slider) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== ' ' || !slider.state.isKeyboardFocused) return;
      if (isInteractiveTarget(event.target)) return;
      event.preventDefault();
      toggle();
    };
    slider.root.addEventListener('keydown', handleKeyDown);
    return () => slider.root.removeEventListener('keydown', handleKeyDown);
  }, [slider, toggle]);

  if (!isKeyboardFocused) return null;
  const text = { ...DEFAULT_LABELS, ...labels };
  return (
    <button
      type="button"
      className={className ?? 'ab-slider-autoplay-indicator'}
      aria-label={isPlaying ? text.pause : text.play}
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      onClick={toggle}
    >
      {icon(isPlaying)}
    </button>
  );
}
