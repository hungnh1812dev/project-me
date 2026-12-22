import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { Draggable } from 'gsap/Draggable';
import { InertiaPlugin } from 'gsap/InertiaPlugin';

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
  /** Sets the position and reports one frame in the given state (drag and throw frames). */
  renderAt(position: number, state: MotionState): void;
  /** Sets the position without any frame or event. */
  setPosition(position: number): void;
  /** Sets the position and reports one idle frame. */
  jumpTo(position: number): void;
  /** Tweens the position and reports a moving frame per tick, then one idle frame. */
  moveTo(position: number, options: MoveOptions): void;
  /** Stops any move where it is, with no frame. */
  stop(): void;
  /** Kills the timeline and every tween it started. */
  kill(): void;
}

export function createMotion(onFrame: (state: MotionState) => void): Motion {
  registerGsapPlugins();
  const cursor = { position: 0 };
  const timeline = gsap.timeline({ paused: true });

  return {
    get position() {
      return cursor.position;
    },
    get isMoving() {
      return timeline.isActive();
    },
    renderAt(position, state) {
      cursor.position = position;
      onFrame(state);
    },
    setPosition(position) {
      cursor.position = position;
    },
    jumpTo(position) {
      timeline.clear();
      cursor.position = position;
      onFrame('idle');
    },
    moveTo(position, { durationS, ease }) {
      timeline.clear();
      timeline.to(cursor, {
        position,
        duration: durationS,
        ease,
        onUpdate: () => onFrame('moving'),
        onComplete: () => {
          // The tween's last value can miss the target by a float error; the end position must be exact.
          cursor.position = position;
          onFrame('idle');
        },
      });
      timeline.play(0);
    },
    stop() {
      timeline.clear();
    },
    kill() {
      timeline.kill();
    },
  };
}
