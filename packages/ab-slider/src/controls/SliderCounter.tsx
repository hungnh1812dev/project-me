import type { ReactNode } from 'react';

import { DEFAULT_LABELS, type Labels, type Slider } from '../engine';
import { useSliderState } from '../react';

export const ARROW_STYLES = ['line', 'chevron'] as const;
export type ArrowStyle = (typeof ARROW_STYLES)[number];

const COUNT_PAD_LENGTH = 2;

export interface SliderCounterProps {
  slider: Slider | undefined;
  /** Replaces the default `01 / 05` text; `index` is zero-based. */
  renderCount?: (index: number, count: number) => ReactNode;
  /** Draws the arrow of a button; the default follows `arrowStyle`. */
  arrowIcon?: (direction: 'previous' | 'next') => ReactNode;
  arrowStyle?: ArrowStyle;
  labels?: Partial<Pick<Labels, 'previous' | 'next'>>;
  className?: string;
}

const ARROW_CHARACTERS: Record<ArrowStyle, Record<'previous' | 'next', string>> = {
  line: { previous: '\u2190', next: '\u2192' },
  chevron: { previous: '\u2039', next: '\u203A' },
};

function padCount(value: number): string {
  return String(value).padStart(COUNT_PAD_LENGTH, '0');
}

/** Previous and next buttons around `01 / 05`; the ends disable them in bounded mode; hidden while the slider is inactive (AS-31). */
export function SliderCounter({
  slider,
  renderCount,
  arrowIcon,
  arrowStyle = 'line',
  labels,
  className,
}: SliderCounterProps) {
  const { index, lastIndex, isAtStart, isAtEnd, isActive } = useSliderState(slider);
  if (!slider || !isActive) return null;
  const text = { ...DEFAULT_LABELS, ...labels };
  const count = lastIndex + 1;
  const isBounded = !slider.settings.isLoop;
  const drawArrow = arrowIcon ?? ((direction) => ARROW_CHARACTERS[arrowStyle][direction]);
  return (
    <div className={className ?? 'ab-slider-counter'}>
      <button
        type="button"
        className="ab-slider-counter__button"
        aria-label={text.previous}
        disabled={isBounded && isAtStart}
        onClick={() => slider.slidePrev()}
      >
        {drawArrow('previous')}
      </button>
      <span className="ab-slider-counter__text">
        {renderCount ? renderCount(index, count) : `${padCount(index + 1)} / ${padCount(count)}`}
      </span>
      <button
        type="button"
        className="ab-slider-counter__button"
        aria-label={text.next}
        disabled={isBounded && isAtEnd}
        onClick={() => slider.slideNext()}
      >
        {drawArrow('next')}
      </button>
    </div>
  );
}
