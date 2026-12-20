import { SLIDER_CLASS, type Slider, type SliderPlugin } from '../engine';
import { createSlideStyles, crossLengthPxOf, type SlideStyle } from './SlideStyle';

export interface TopCardOptions {
  /** Share of a slide the top card moves along the direction, per slide of offset. */
  topStretchX?: number;
  /** Share of a slide the top card moves across the direction, per slide of offset. */
  topStretchY?: number;
  /** Degrees of turn around each fixed axis, per slide of offset. */
  topRotateX?: number;
  topRotateY?: number;
  topRotateZ?: number;
  /** Size gained per slide of offset. */
  topScale?: number;
  /** Opacity lost per slide of offset; the card fades out at `1 / topProgress` slides. */
  topProgress?: number;
}

export const TOP_CARD_DEFAULTS = {
  topStretchX: 0,
  topStretchY: 0,
  topRotateX: 0,
  topRotateY: 0,
  topRotateZ: 0,
  topScale: 0,
  topProgress: 1,
} as const satisfies Required<TopCardOptions>;

export const TOP_CARD_WEIGHT_PROPERTY = '--ab-top-card-weight';

const FULL_PERCENT = 100;
const TOP_CARD_Z_PX = 0;
const NEXT_CARD_Z_PX = -1;
const WAITING_CARD_Z_PX = -2;

/**
 * Draws one card on top: it keeps the place of the selected slide (the slide's own
 * shift is cancelled) and moves, turns and fades by its `offset`. Shared with `StackPlugin`.
 */
export function drawTopCard(
  style: SlideStyle,
  offset: number,
  options: Required<TopCardOptions>,
  crossLengthPx: number,
): void {
  const distance = Math.abs(offset);
  style.shiftPercent((options.topStretchX - 1) * offset * FULL_PERCENT);
  style.crossPx(options.topStretchY * offset * crossLengthPx);
  style.z(TOP_CARD_Z_PX);
  style.rotateX(options.topRotateX * offset);
  style.rotateY(options.topRotateY * offset);
  style.rotateZ(options.topRotateZ * offset);
  style.scale(1 + options.topScale * distance);
  style.opacity(Math.max(0, 1 - distance * options.topProgress));
  style.weight(1 - Math.min(distance, 1));
}

function closestIndex(offsets: readonly number[], target: number, skipIndex: number): number {
  let closest = -1;
  offsets.forEach((offset, slideIndex) => {
    if (slideIndex === skipIndex) return;
    if (closest < 0 || Math.abs(offset - target) < Math.abs((offsets[closest] ?? 0) - target)) {
      closest = slideIndex;
    }
  });
  return closest;
}

export class TopCardPlugin implements SliderPlugin {
  private readonly options: Required<TopCardOptions>;
  private readonly styles = createSlideStyles(TOP_CARD_WEIGHT_PROPERTY);
  private isDrawn = false;

  constructor(options: TopCardOptions = {}) {
    this.options = { ...TOP_CARD_DEFAULTS, ...options };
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
    this.isDrawn = false;
    slider.root.classList.remove(SLIDER_CLASS.threeD);
  }

  private draw(slider: Slider): void {
    if (!slider.state.isActive) {
      if (this.isDrawn) {
        this.styles.reset();
        this.isDrawn = false;
      }
      return;
    }
    this.isDrawn = true;
    const { offsets } = slider.state;
    const topIndex = closestIndex(offsets, 0, -1);
    const topOffset = offsets[topIndex] ?? 0;
    const nextIndex = closestIndex(offsets, topOffset + (topOffset > 0 ? -1 : 1), topIndex);
    const crossLengthPx = crossLengthPxOf(slider);
    let slideIndex = 0;
    this.styles.forEachSlide(slider, (style, offset) => {
      const index = slideIndex;
      slideIndex += 1;
      if (index === topIndex) {
        drawTopCard(style, offset, this.options, crossLengthPx);
        return;
      }
      style.shiftPercent(-offset * FULL_PERCENT);
      style.crossPx(0);
      style.rotateX(0);
      style.rotateY(0);
      style.rotateZ(0);
      style.scale(1);
      style.opacity(1);
      style.weight(0);
      style.z(index === nextIndex ? NEXT_CARD_Z_PX : WAITING_CARD_Z_PX);
    });
  }
}
