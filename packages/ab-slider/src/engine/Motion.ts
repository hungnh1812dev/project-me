import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { Draggable } from 'gsap/Draggable';
import { InertiaPlugin } from 'gsap/InertiaPlugin';

import { SPRING } from './Slider.constants';

export type MotionState = 'dragging' | 'moving' | 'idle';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

let areGsapPluginsRegistered = false;

/** Registers the GSAP plugins once, when the first slider is created in a browser (AS-3). */
function registerGsapPlugins(): void {
  if (areGsapPluginsRegistered || typeof window === 'undefined') return;
  gsap.registerPlugin(Draggable, InertiaPlugin, CustomEase);
  areGsapPluginsRegistered = true;
}

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

export interface MoveOptions {
  durationS: number;
  ease: string;
}

/** Owns the slider's position (in slides) and the one GSAP timeline that moves it. */
export interface Motion {
  readonly position: number;
  /** True while the move timeline is running. */
  readonly isMoving: boolean;
  /** Speed in slides per second, from the last two frames; 0 at rest. */
  readonly velocity: number;
  /** Where the running move ends; undefined at rest. */
  readonly targetPosition: number | undefined;
  /** Sets the position and reports one frame in the given state (drag and throw frames). */
  renderAt(position: number, state: MotionState): void;
  /** Sets the position without any frame or event. */
  setPosition(position: number): void;
  /** Sets the position and reports one idle frame. */
  jumpTo(position: number): void;
  /** Tweens the position and reports a moving frame per tick, then one idle frame. */
  moveTo(position: number, options: MoveOptions): void;
  /**
   * Settles on the position like a critically damped spring: it starts from the present place and
   * the given speed (slides per second), never overshoots and is at rest within `SPRING.maxS`.
   * With reduced motion it jumps (AS-15).
   */
  springTo(position: number, velocity?: number): void;
  /** Stops any move where it is, with no frame. */
  stop(): void;
  /** Kills the timeline and every tween it started. */
  kill(): void;
}

export function createMotion(onFrame: (state: MotionState) => void): Motion {
  registerGsapPlugins();
  const cursor = { position: 0 };
  const timeline = gsap.timeline({ paused: true });
  let velocity = 0;
  let targetPosition: number | undefined;
  let lastSample = { position: 0, timeMs: 0 };

  function sampleVelocity(): void {
    const timeMs = performance.now();
    const elapsedS = (timeMs - lastSample.timeMs) / 1000;
    if (elapsedS > 0) velocity = (cursor.position - lastSample.position) / elapsedS;
    lastSample = { position: cursor.position, timeMs };
  }

  function rest(): void {
    velocity = 0;
    targetPosition = undefined;
  }

  function finishAt(position: number): void {
    cursor.position = position;
    rest();
    onFrame('idle');
  }

  const motion: Motion = {
    get position() {
      return cursor.position;
    },
    get isMoving() {
      return timeline.isActive();
    },
    get velocity() {
      return velocity;
    },
    get targetPosition() {
      return targetPosition;
    },
    renderAt(position, state) {
      cursor.position = position;
      sampleVelocity();
      onFrame(state);
    },
    setPosition(position) {
      cursor.position = position;
    },
    jumpTo(position) {
      timeline.clear();
      finishAt(position);
    },
    moveTo(position, { durationS, ease }) {
      timeline.clear();
      targetPosition = position;
      lastSample = { position: cursor.position, timeMs: performance.now() };
      timeline.to(cursor, {
        position,
        duration: durationS,
        ease,
        onUpdate: () => {
          sampleVelocity();
          onFrame('moving');
        },
        // The tween's last value can miss the target by a float error; the end position must be exact.
        onComplete: () => finishAt(position),
      });
      timeline.play(0);
    },
    springTo(position, startVelocity = velocity) {
      if (prefersReducedMotion()) {
        motion.jumpTo(position);
        return;
      }
      timeline.clear();
      targetPosition = position;
      const { omega } = SPRING;
      const gap = cursor.position - position;
      const slope = startVelocity + omega * gap;
      // A slope against the gap would cross the target once; keeping it with the gap never does.
      const safeSlope = gap > 0 ? Math.max(slope, 0) : Math.min(slope, 0);
      const clock = { seconds: 0 };
      timeline.to(clock, {
        seconds: SPRING.maxS,
        duration: SPRING.maxS,
        ease: 'none',
        onUpdate: () => {
          const decay = Math.exp(-omega * clock.seconds);
          const offset = (gap + safeSlope * clock.seconds) * decay;
          const speed = (safeSlope - omega * (gap + safeSlope * clock.seconds)) * decay;
          if (Math.abs(offset) < SPRING.restSlides && Math.abs(speed) < SPRING.restSlidesPerS) {
            timeline.clear();
            finishAt(position);
            return;
          }
          cursor.position = position + offset;
          velocity = speed;
          onFrame('moving');
        },
        onComplete: () => finishAt(position),
      });
      timeline.play(0);
    },
    stop() {
      timeline.clear();
      rest();
    },
    kill() {
      timeline.kill();
    },
  };
  return motion;
}
