import { SLIDER_CLASS, type Slider, type SliderPlugin } from '../engine';
import { createSlideStyles, crossLengthPxOf } from './SlideStyle';
import { drawTopCard, TOP_CARD_DEFAULTS, type TopCardOptions } from './TopCardPlugin';

export interface StackOptions extends TopCardOptions {
  /** Most cards shown in the stack; further cards are invisible. */
  maxStack?: number;
  /** Distance behind the top card, in px per card. */
  depth?: number;
  /** Opacity lost per card behind. */
  opacity?: number;
  /** Share of a slide a stacked card is moved along the direction, per card. */
  stretchX?: number;
  /** Share of a slide a stacked card is moved across the direction, per card. */
  stretchY?: number;
  /** Degrees of turn around each fixed axis, per card. */
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
}

export const STACK_DEFAULTS = {
  maxStack: 5,
  depth: 150,
  opacity: 0.15,
  stretchX: 0.5,
  stretchY: 0,
  rotateX: 0,
  rotateY: 0,
  rotateZ: 0,
  ...TOP_CARD_DEFAULTS,
  topStretchX: 0.4,
  topRotateZ: 10,
  topProgress: 0.5,
} as const satisfies Required<StackOptions>;

export const STACK_WEIGHT_PROPERTY = '--ab-stack-weight';

const FULL_PERCENT = 100;

export class StackPlugin implements SliderPlugin {
  private readonly options: Required<StackOptions>;
  private readonly styles = createSlideStyles(STACK_WEIGHT_PROPERTY);
  private hasWarned = false;
  private isDrawn = false;

  constructor(options: StackOptions = {}) {
    this.options = { ...STACK_DEFAULTS, ...options };
  }

  setup(slider: Slider): void {
    if (this.isSupported(slider)) slider.root.classList.add(SLIDER_CLASS.threeD);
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

  private isSupported(slider: Slider): boolean {
    if (slider.settings.align !== 'center') return true;
    if (!this.hasWarned) {
      this.hasWarned = true;
      console.warn('ab-slider: StackPlugin works with `align` start or end only; it does nothing.');
    }
    return false;
  }

  private draw(slider: Slider): void {
    if (!this.isSupported(slider)) return;
    if (!slider.state.isActive) {
      if (this.isDrawn) {
        this.styles.reset();
        this.isDrawn = false;
      }
      return;
    }
    this.isDrawn = true;
    const { maxStack, depth, opacity, stretchX, stretchY, rotateX, rotateY, rotateZ } =
      this.options;
    const { topProgress } = this.options;
    const { count } = slider.state;
    const { isLoop, align } = slider.settings;
    const crossLengthPx = crossLengthPxOf(slider);
    this.styles.forEachSlide(slider, (style, offset) => {
      const isLeaving = align === 'start' ? offset < 0 : offset > 0;
      if (isLeaving && Math.abs(offset) < topProgress) {
        drawTopCard(style, offset, this.options, crossLengthPx);
        return;
      }
      const isWrapped = isLeaving && isLoop;
      const stackOffset = isWrapped ? offset + Math.sign(-offset) * count : offset;
      const distance = Math.abs(stackOffset);
      const isHidden = (isLeaving && !isLoop) || distance >= maxStack;
      style.shiftPercent((-offset + stretchX * stackOffset) * FULL_PERCENT);
      style.crossPx(stretchY * stackOffset * crossLengthPx);
      style.z(-distance * depth);
      style.rotateX(rotateX * stackOffset);
      style.rotateY(rotateY * stackOffset);
      style.rotateZ(rotateZ * stackOffset);
      style.scale(1);
      style.opacity(isHidden ? 0 : Math.max(0, 1 - distance * opacity));
      style.weight(1 - Math.min(distance, 1));
    });
  }
}
