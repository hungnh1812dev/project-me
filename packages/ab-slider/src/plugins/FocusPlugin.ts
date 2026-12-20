import type { Slider, SliderPlugin } from '../engine';
import { createSlideStyles } from './SlideStyle';

export interface FocusOptions {
  /** Scale of a slide beyond `offset + threshold`. */
  scale?: number;
  /** Slides from the selected one that keep full size. */
  offset?: number;
  /** Slides over which the size falls from full to `scale`. */
  threshold?: number;
}

export const FOCUS_DEFAULTS = {
  scale: 0.8,
  offset: 0.4,
  threshold: 0.5,
} as const satisfies Required<FocusOptions>;

export const FOCUS_WEIGHT_PROPERTY = '--ab-focus-weight';

export class FocusPlugin implements SliderPlugin {
  private readonly options: Required<FocusOptions>;
  private readonly styles = createSlideStyles(FOCUS_WEIGHT_PROPERTY);
  private isDrawn = false;

  constructor(options: FocusOptions = {}) {
    this.options = { ...FOCUS_DEFAULTS, ...options };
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

  destroy(): void {
    this.styles.reset();
    this.isDrawn = false;
  }

  private draw(slider: Slider): void {
    if (!slider.state.isActive) {
      if (this.isDrawn) this.destroy();
      return;
    }
    const { scale, offset: fullSizeOffset, threshold } = this.options;
    this.isDrawn = true;
    this.styles.forEachSlide(slider, (style, offset) => {
      const progress =
        threshold > 0
          ? Math.min(1, Math.max(0, (Math.abs(offset) - fullSizeOffset) / threshold))
          : Number(Math.abs(offset) > fullSizeOffset);
      style.scale(1 - (1 - scale) * progress);
      style.weight(1 - progress);
    });
  }
}
