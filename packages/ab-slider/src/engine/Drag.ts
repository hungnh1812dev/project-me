import { gsap } from 'gsap';
import { Draggable } from 'gsap/Draggable';
import { InertiaPlugin } from 'gsap/InertiaPlugin';

import type { SliderDirection } from './Layout';
import type { Motion } from './Motion';
import { endPositionFor, snapTarget, type MoveMode } from './Position.rules';
import {
  DRAG_RESISTANCE,
  DRAG_THRESHOLD_PX,
  EDGE_RESISTANCE,
  SPRING,
  THROW_DURATION_S,
} from './Slider.constants';

export interface SliderDragEvent {
  /** Position in slides the pointer has dragged the track to. */
  position: number;
  /** Speed in slides per second; positive moves toward later slides. */
  velocity: number;
}

/** What a drag needs to know about the slider's layout right now. */
export interface DragMeasure {
  slideLengthPx: number;
  slidesInView: number;
  count: number;
}

/** The plugin hooks of AS-20; each `true` means a plugin took that movement over. */
export interface DragHooks {
  dragStart(event: SliderDragEvent): void;
  drag(event: SliderDragEvent): boolean;
  release(event: SliderDragEvent): boolean;
  snapTo(position: number): boolean;
}

export interface DragConfig {
  dragArea: HTMLElement;
  direction: SliderDirection;
  mode: MoveMode;
  throwResistance: number;
  /** `spring` settles a release with the engine's spring instead of the inertia throw. */
  settle: 'ease' | 'spring';
  maxThrowSlides?: number | undefined;
  motion: Motion;
  measure: () => DragMeasure;
  hooks: DragHooks;
}

export interface Drag {
  /** Turns dragging on or off (the option, and the slider being active). */
  setEnabled(isEnabled: boolean): void;
  /** Stops a throw in progress, with no frame. */
  stop(): void;
  destroy(): void;
}

/**
 * Stops the click that ends a drag (AS-12). It watches the pointer on its own, so the
 * answer does not depend on how Draggable orders its events.
 */
function suppressClickAfterDrag(
  dragArea: HTMLElement,
  axis: 'clientX' | 'clientY',
  isEnabled: () => boolean,
): () => void {
  let pressedAt: number | undefined;
  let isDragged = false;

  function handlePointerDown(event: PointerEvent): void {
    isDragged = false;
    pressedAt = isEnabled() && event.isPrimary !== false ? event[axis] : undefined;
    if (pressedAt === undefined) return;
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
  }

  function handlePointerMove(event: PointerEvent): void {
    if (pressedAt !== undefined && Math.abs(event[axis] - pressedAt) >= DRAG_THRESHOLD_PX) {
      isDragged = true;
    }
  }

  function handlePointerEnd(): void {
    pressedAt = undefined;
    stopWatchingPointer();
  }

  function stopWatchingPointer(): void {
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerEnd);
    window.removeEventListener('pointercancel', handlePointerEnd);
  }

  function handleClick(event: MouseEvent): void {
    if (!isDragged) return;
    isDragged = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function handleKeyDown(): void {
    isDragged = false;
  }

  dragArea.addEventListener('pointerdown', handlePointerDown, true);
  dragArea.addEventListener('click', handleClick, true);
  dragArea.addEventListener('keydown', handleKeyDown, true);
  return () => {
    stopWatchingPointer();
    dragArea.removeEventListener('pointerdown', handlePointerDown, true);
    dragArea.removeEventListener('click', handleClick, true);
    dragArea.removeEventListener('keydown', handleKeyDown, true);
  };
}

export function createDrag(config: DragConfig): Drag {
  const {
    dragArea,
    direction,
    mode,
    throwResistance,
    settle,
    maxThrowSlides,
    motion,
    measure,
    hooks,
  } = config;
  const isHorizontal = direction === 'horizontal';
  const axisProp = isHorizontal ? 'x' : 'y';
  const proxy = document.createElement('div');
  let isEnabled = false;
  let isDragStarted = false;
  let wasMoving = false;
  let originPosition = 0;
  let throwTween: gsap.core.Tween | undefined;

  InertiaPlugin.track(proxy, axisProp);

  /** Slides per pixel of pointer travel, with the sign that turns a drag to the right into earlier slides. */
  function slidesPerPx(): number {
    const { slideLengthPx } = measure();
    return slideLengthPx > 0 ? -1 / slideLengthPx : 0;
  }

  function positionAt(px: number): number {
    return originPosition + px * slidesPerPx();
  }

  function pxAt(position: number): number {
    const factor = slidesPerPx();
    return factor === 0 ? 0 : (position - originPosition) / factor;
  }

  function currentPx(): number {
    return Number(gsap.getProperty(proxy, axisProp));
  }

  function eventAt(px: number, velocityPxPerS: number): SliderDragEvent {
    return { position: positionAt(px), velocity: velocityPxPerS * slidesPerPx() };
  }

  function stopThrow(): void {
    throwTween?.kill();
    throwTween = undefined;
  }

  /** Pixel range the track may rest in; none in loop mode. */
  function edgeRangePx(): { low: number; high: number } | undefined {
    if (mode === 'loop') return undefined;
    const { count, slidesInView } = measure();
    return { low: pxAt(endPositionFor(count, slidesInView, mode)), high: pxAt(0) };
  }

  /**
   * Past an end the track follows the pointer only in part. Draggable's own bounds are not
   * used: on release it moves the element back into them before the release callback runs,
   * so the release speed and place would be read after that jump.
   */
  function resistPx(px: number): number {
    const range = edgeRangePx();
    if (!range) return px;
    if (px > range.high) return range.high + (px - range.high) * (1 - EDGE_RESISTANCE);
    if (px < range.low) return range.low + (px - range.low) * (1 - EDGE_RESISTANCE);
    return px;
  }

  function handlePressInit(): void {
    wasMoving = motion.isMoving || throwTween !== undefined;
    stopThrow();
    motion.stop();
    isDragStarted = false;
    originPosition = motion.position;
    gsap.set(proxy, { x: 0, y: 0 });
    // The reset above is a jump of the tracked value, not pointer speed: start the tracker again.
    InertiaPlugin.untrack(proxy, axisProp);
    InertiaPlugin.track(proxy, axisProp);
    draggable?.update();
  }

  function handleDragStart(): void {
    isDragStarted = true;
    hooks.dragStart(eventAt(currentPx(), InertiaPlugin.getVelocity(proxy, axisProp)));
  }

  function handleDrag(): void {
    const px = resistPx(currentPx());
    const event = eventAt(px, InertiaPlugin.getVelocity(proxy, axisProp));
    if (hooks.drag(event)) return;
    motion.renderAt(event.position, 'dragging');
  }

  function startThrow(velocityPxPerS: number): void {
    const { count, slidesInView } = measure();
    let targetPosition: number | undefined;
    let isTakenOver = false;

    function endPx(naturalPx: number): number {
      targetPosition = snapTarget({
        position: positionAt(naturalPx),
        startPosition: originPosition,
        count,
        slidesInView,
        mode,
        maxThrowSlides,
      });
      if (hooks.snapTo(targetPosition)) isTakenOver = true;
      return pxAt(targetPosition);
    }

    const range =
      mode === 'loop' ? {} : { min: pxAt(endPositionFor(count, slidesInView, mode)), max: pxAt(0) };
    throwTween = gsap.to(proxy, {
      inertia: {
        [axisProp]: { velocity: velocityPxPerS, end: endPx, ...range },
        resistance: throwResistance,
        duration: THROW_DURATION_S,
      },
      onStart: () => {
        if (isTakenOver) stopThrow();
      },
      onUpdate: () => motion.renderAt(positionAt(currentPx()), 'moving'),
      onComplete: () => {
        throwTween = undefined;
        motion.renderAt(targetPosition ?? positionAt(currentPx()), 'idle');
      },
    });
  }

  /** Settles at the slide the release speed points to, at most `SPRING.maxThrowSlides` from where the drag began. */
  function startSpring(event: SliderDragEvent): void {
    const { count, slidesInView } = measure();
    const targetPosition = snapTarget({
      position: event.position + event.velocity * SPRING.throwProjectionS,
      startPosition: originPosition,
      count,
      slidesInView,
      mode,
      maxThrowSlides: Math.min(maxThrowSlides ?? SPRING.maxThrowSlides, SPRING.maxThrowSlides),
    });
    if (hooks.snapTo(targetPosition)) return;
    motion.springTo(targetPosition, event.velocity);
  }

  function handleRelease(): void {
    if (!isDragStarted && !wasMoving) return;
    const velocityPxPerS = isDragStarted ? InertiaPlugin.getVelocity(proxy, axisProp) : 0;
    isDragStarted = false;
    const releasePx = resistPx(currentPx());
    gsap.set(proxy, { [axisProp]: releasePx });
    const event = eventAt(releasePx, velocityPxPerS);
    if (hooks.release(event)) return;
    if (settle === 'spring') startSpring(event);
    else startThrow(velocityPxPerS);
  }

  const draggable = Draggable.create(proxy, {
    trigger: dragArea,
    type: axisProp,
    minimumMovement: DRAG_THRESHOLD_PX,
    dragResistance: DRAG_RESISTANCE,
    allowContextMenu: true,
    onPressInit: handlePressInit,
    onDragStart: handleDragStart,
    onDrag: handleDrag,
    onRelease: handleRelease,
  })[0];
  draggable?.disable();

  const stopSuppressingClick = suppressClickAfterDrag(
    dragArea,
    isHorizontal ? 'clientX' : 'clientY',
    () => isEnabled,
  );

  return {
    setEnabled(next) {
      if (next === isEnabled) return;
      isEnabled = next;
      if (!next) stopThrow();
      draggable?.enabled(next);
    },
    stop: stopThrow,
    destroy() {
      stopThrow();
      stopSuppressingClick();
      draggable?.kill();
      InertiaPlugin.untrack(proxy, axisProp);
    },
  };
}
