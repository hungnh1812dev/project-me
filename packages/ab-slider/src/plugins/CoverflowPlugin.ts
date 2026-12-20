import { SLIDER_CLASS, type Slider, type SliderPlugin } from '../engine';
import { createSlideStyles, directionOf } from './SlideStyle';

/** A length: a number is px, a string ends with `%` (of the slide's length). */
export type CoverflowLength = number | `${number}%`;

export interface CoverflowOptions {
  /** How far behind the selected slide the others sit, per slide of offset. */
  depth?: CoverflowLength;
  /** Pulls slides toward the selected one along the direction, per slide of offset. */
  stretchX?: CoverflowLength;
  /** Moves slides across the direction, per slide of offset. */
  stretchY?: CoverflowLength;
  /** Degrees of turn for a slide one offset away. */
  rotate?: number;
  /** Size lost one offset away, 0 to 1. */
  scale?: number;
  /** Opacity lost one offset away, 0 to 1. */
  opacity?: number;
}

export const COVERFLOW_DEFAULTS = {
  depth: 200,
  stretchX: 50,
  stretchY: 0,
  rotate: 0,
  scale: 0,
  opacity: 0,
} as const satisfies Required<CoverflowOptions>;

export const COVERFLOW_WEIGHT_PROPERTY = '--ab-coverflow-weight';

const PERCENT_SUFFIX = '%';

function toPx(length: CoverflowLength, slideLengthPx: number): number {
  if (typeof length === 'number') return length;
  return (Number.parseFloat(length) / 100) * slideLengthPx;
}

function slideLengthPxOf(slider: Slider): number {
  const slide = slider.slides[0];
  if (!slide) return 0;
  return directionOf(slider) === 'vertical' ? slide.offsetHeight : slide.offsetWidth;
}

export class CoverflowPlugin implements SliderPlugin {
  private readonly options: Required<CoverflowOptions>;
  private readonly styles = createSlideStyles(COVERFLOW_WEIGHT_PROPERTY);

  constructor(options: CoverflowOptions = {}) {
    this.options = { ...COVERFLOW_DEFAULTS, ...options };
  }

  setup(slider: Slider): void {
    slider.root.classList.add(SLIDER_CLASS.threeD);
  }

  afterSetup(slider: Slider): void {
    this.draw(slider);
  }

  update(slider: Slider): void {
    this.draw(slider);
  }

  resize(slider: Slider): void {
    this.draw(slider);
  }

  destroy(slider: Slider): void {
    this.styles.reset();
    slider.root.classList.remove(SLIDER_CLASS.threeD);
  }

  private draw(slider: Slider): void {
    const { depth, stretchX, stretchY, rotate, scale, opacity } = this.options;
    const slideLengthPx = slideLengthPxOf(slider);
    const isVertical = directionOf(slider) === 'vertical';
    const turnSign = isVertical ? 1 : -1;
    this.styles.forEachSlide(slider, (style, offset) => {
      const distance = Math.abs(offset);
      const nearness = Math.min(distance, 1);
      const signedNearness = Math.max(-1, Math.min(1, offset));
      if (typeof stretchX === 'string' && stretchX.endsWith(PERCENT_SUFFIX)) {
        style.shiftPercent(-Number.parseFloat(stretchX) * offset);
      } else style.shiftPx(-toPx(stretchX, slideLengthPx) * offset);
      style.crossPx(toPx(stretchY, slideLengthPx) * distance);
      style.z(-toPx(depth, slideLengthPx) * distance);
      style.rotate(turnSign * rotate * signedNearness);
      style.scale(1 - scale * nearness);
      style.opacity(1 - opacity * nearness);
      style.weight(1 - nearness);
    });
  }
}
