import { gsap } from 'gsap';

import { SLIDER_CLASS, type Slider, type SliderDirection } from '../engine';

/** Setters of one slide's content element, created once and reused every frame (AS-21). */
export interface SlideStyle {
  /** Shift along the slider's direction, in percent of the element (`xPercent` / `yPercent`). */
  shiftPercent(value: number): void;
  shiftPx(value: number): void;
  /** Shift across the slider's direction, in px. */
  crossPx(value: number): void;
  z(value: number): void;
  /** Degrees around the axis across the direction (`rotationY` horizontal, `rotationX` vertical). */
  rotate(value: number): void;
  /** Degrees around the fixed x, y and z axes, whatever the direction. */
  rotateX(value: number): void;
  rotateY(value: number): void;
  rotateZ(value: number): void;
  scale(value: number): void;
  opacity(value: number): void;
  weight(value: number): void;
  reset(): void;
}

type ValueSetter = (value: number) => void;

/** `quickSetter` is typed as a bare `Function`; this is the shape it returns for one number. */
function setterFor(target: HTMLElement, property: string, unit?: string): ValueSetter {
  return gsap.quickSetter(target, property, unit) as ValueSetter;
}

const DEGREES = 'deg';
/** A unit-less quickSetter on a rotation or scale drops it from the transform once x or z is also set. */
const NO_UNIT = '';

const CLEARED_PROPS = 'transform,opacity';

export function createSlideStyle(
  target: HTMLElement,
  direction: SliderDirection,
  weightProperty: string,
): SlideStyle {
  const isVertical = direction === 'vertical';
  const shiftPercent = setterFor(target, isVertical ? 'yPercent' : 'xPercent');
  const shiftPx = setterFor(target, isVertical ? 'y' : 'x', 'px');
  const crossPx = setterFor(target, isVertical ? 'x' : 'y', 'px');
  const z = setterFor(target, 'z', 'px');
  const rotate = setterFor(target, isVertical ? 'rotationX' : 'rotationY', DEGREES);
  const rotateX = setterFor(target, 'rotationX', DEGREES);
  const rotateY = setterFor(target, 'rotationY', DEGREES);
  const rotateZ = setterFor(target, 'rotationZ', DEGREES);
  const scaleX = setterFor(target, 'scaleX', NO_UNIT);
  const scaleY = setterFor(target, 'scaleY', NO_UNIT);
  const opacity = setterFor(target, 'opacity');
  const weight = setterFor(target, weightProperty);
  return {
    shiftPercent,
    shiftPx,
    crossPx,
    z,
    rotate,
    rotateX,
    rotateY,
    rotateZ,
    scale(value) {
      scaleX(value);
      scaleY(value);
    },
    opacity,
    weight,
    reset() {
      gsap.set(target, { clearProps: CLEARED_PROPS });
      target.style.removeProperty(weightProperty);
    },
  };
}

export function directionOf(slider: Slider): SliderDirection {
  return slider.root.classList.contains(SLIDER_CLASS.vertical) ? 'vertical' : 'horizontal';
}

/** Length of a slide across the slider's direction, in px. */
export function crossLengthPxOf(slider: Slider): number {
  const slide = slider.slides[0];
  if (!slide) return 0;
  return slider.settings.direction === 'vertical' ? slide.offsetWidth : slide.offsetHeight;
}

/** The element a plugin draws on: the slide's first child, because the engine owns the slide's own transform. */
export function contentOf(slide: HTMLElement): HTMLElement | null {
  const content = slide.firstElementChild;
  return content instanceof HTMLElement ? content : null;
}

/** One plugin's setters for every slide of its slider. */
export interface SlideStyles {
  /** Calls `draw` with each slide's setters and its `offset` (slides from the selected one). */
  forEachSlide(slider: Slider, draw: (style: SlideStyle, offset: number) => void): void;
  reset(): void;
}

export function createSlideStyles(weightProperty: string): SlideStyles {
  const styles = new Map<HTMLElement, SlideStyle>();
  return {
    forEachSlide(slider, draw) {
      const direction = directionOf(slider);
      const { offsets } = slider.state;
      slider.slides.forEach((slide, slideIndex) => {
        const content = contentOf(slide);
        if (!content) return;
        let style = styles.get(content);
        if (!style) {
          style = createSlideStyle(content, direction, weightProperty);
          styles.set(content, style);
        }
        draw(style, offsets[slideIndex] ?? 0);
      });
    },
    reset() {
      styles.forEach((style) => style.reset());
      styles.clear();
    },
  };
}
