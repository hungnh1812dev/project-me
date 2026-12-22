import type { SliderDirection } from './Layout';

export interface WheelInputConfig {
  root: HTMLElement;
  direction: SliderDirection;
  /** Quiet time that separates two wheel gestures (AS-13). */
  gapMs: number;
  isActive: () => boolean;
  /** Called once per gesture; `step` is `1` toward later slides, `-1` toward earlier ones. */
  onGesture: (step: 1 | -1) => void;
}

export interface WheelInput {
  destroy(): void;
}

/**
 * Turns the wheel and the trackpad into one slide move per gesture (AS-13). Every wheel event,
 * including the tail of trackpad inertia, restarts the quiet time, so a gesture ends only after
 * `gapMs` without events. The listener is not passive so it can cancel the page scroll, and it
 * cancels only the slider's own axis.
 */
export function createWheelInput(config: WheelInputConfig): WheelInput {
  const { root, direction, gapMs, isActive, onGesture } = config;
  let lastEventAt = Number.NEGATIVE_INFINITY;

  function handleWheel(event: WheelEvent): void {
    if (!isActive()) return;
    const axisDelta = direction === 'vertical' ? event.deltaY : event.deltaX;
    const crossDelta = direction === 'vertical' ? event.deltaX : event.deltaY;
    if (axisDelta === 0 || Math.abs(axisDelta) <= Math.abs(crossDelta)) return;
    event.preventDefault();
    const now = performance.now();
    const isNewGesture = now - lastEventAt > gapMs;
    lastEventAt = now;
    if (isNewGesture) onGesture(axisDelta > 0 ? 1 : -1);
  }

  root.addEventListener('wheel', handleWheel, { passive: false });
  return {
    destroy() {
      root.removeEventListener('wheel', handleWheel);
    },
  };
}
