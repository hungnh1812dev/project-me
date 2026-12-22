import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';

import {
  prefersReducedMotion,
  type Slider,
  type SliderDragEvent,
  type SliderPlugin,
} from '../engine';
import { contentOf, directionOf } from './SlideStyle';

export interface SpringOptions {
  /** Seconds between one slide's start and the next one's, from the leading edge. */
  delay?: number;
  /** Seconds each slide takes to settle. */
  durationS?: number;
  /** Degrees of tilt a slide starts with, easing back to 0. */
  tiltDeg?: number;
}

export const SPRING_DEFAULTS = {
  delay: 0.15,
  durationS: 1.3,
  tiltDeg: 6,
} as const satisfies Required<SpringOptions>;

/** Slides the pointer must drag for a release to move one slide. */
const DRAG_THRESHOLD_SLIDES = 0.15;
/** Slides per second that count as a flick when the drag was short. */
const FLICK_SLIDES_PER_S = 0.5;
/** Slides from the selected one over which the stagger runs; slides beyond it start with the last rank. */
const STAGGER_REACH_SLIDES = 2;
const PERCENT_PER_SLIDE = 100;
const SPRING_EASE_NAME = 'abSpring';
const SPRING_EASE_PATH =
  'M0,0 C0.14,0 0.24,0.9 0.36,1.14 0.46,1.3 0.5,0.95 0.6,0.97 0.75,1.02 0.85,0.99 1,1';

let springEase: gsap.EaseFunction | undefined;

function getSpringEase(): gsap.EaseFunction {
  if (!springEase) {
    gsap.registerPlugin(CustomEase);
    springEase = CustomEase.create(SPRING_EASE_NAME, SPRING_EASE_PATH);
  }
  return springEase;
}

/** How far a slide moved on screen, in slides; a slide that wrapped round a loop moves the short way. */
function shiftOf(before: number, after: number, count: number): number {
  const shift = before - after;
  if (Math.abs(shift) <= count / 2) return shift;
  return shift - Math.sign(shift) * count;
}

/** Moves one slide per drag; every slide then settles with a stagger from the leading edge. */
export class SpringPlugin implements SliderPlugin {
  private readonly options: Required<SpringOptions>;
  private timeline: gsap.core.Timeline | undefined;
  private animated: HTMLElement[] = [];
  private dragStartPosition = 0;
  private isApplyingMove = false;

  constructor(options: SpringOptions = {}) {
    this.options = { ...SPRING_DEFAULTS, ...options };
  }

  dragStart(_slider: Slider, event: SliderDragEvent): void {
    this.dragStartPosition = event.position;
    this.stop();
  }

  drag(): boolean {
    return true;
  }

  release(slider: Slider, event: SliderDragEvent): boolean {
    const step = this.stepOfRelease(event);
    slider.slideTo(slider.state.index + step);
    return true;
  }

  slideTo(slider: Slider, index: number, durationS: number): boolean {
    if (this.isApplyingMove) return false;
    this.stop();
    const offsetsBefore = slider.state.offsets;
    const steps = offsetsBefore[index] ?? 0;
    if (steps === 0) return true;
    this.isApplyingMove = true;
    try {
      slider.slideTo(index, { durationS: 0 });
    } finally {
      this.isApplyingMove = false;
    }
    if (durationS > 0 && !prefersReducedMotion())
      this.settle(slider, offsetsBefore, Math.sign(steps));
    return true;
  }

  destroy(): void {
    this.stop();
  }

  private stepOfRelease({ position, velocity }: SliderDragEvent): number {
    const dragged = position - this.dragStartPosition;
    if (Math.abs(dragged) >= DRAG_THRESHOLD_SLIDES) return Math.sign(dragged);
    return Math.abs(velocity) >= FLICK_SLIDES_PER_S ? Math.sign(velocity) : 0;
  }

  private stop(): void {
    this.timeline?.kill();
    this.timeline = undefined;
    if (this.animated.length > 0) gsap.set(this.animated, { clearProps: 'transform' });
    this.animated = [];
  }

  /** Slides are already at their new place; each starts where it was and eases in, leading edge first. */
  private settle(slider: Slider, offsetsBefore: readonly number[], sign: number): void {
    const { delay, durationS, tiltDeg } = this.options;
    const shiftProperty = directionOf(slider) === 'vertical' ? 'yPercent' : 'xPercent';
    const { offsets, count } = slider.state;
    const timeline = gsap.timeline({ onComplete: () => this.stop() });
    slider.slides.forEach((slide, slideIndex) => {
      const content = contentOf(slide);
      if (!content) return;
      const offset = offsets[slideIndex] ?? 0;
      const shift = shiftOf(offsetsBefore[slideIndex] ?? offset, offset, count);
      const rank = Math.min(
        Math.max(sign > 0 ? offset + STAGGER_REACH_SLIDES : STAGGER_REACH_SLIDES - offset, 0),
        2 * STAGGER_REACH_SLIDES,
      );
      this.animated.push(content);
      timeline.fromTo(
        content,
        { [shiftProperty]: shift * PERCENT_PER_SLIDE, rotation: sign * tiltDeg },
        { [shiftProperty]: 0, rotation: 0, duration: durationS, ease: getSpringEase() },
        rank * delay,
      );
    });
    this.timeline = timeline;
  }
}
