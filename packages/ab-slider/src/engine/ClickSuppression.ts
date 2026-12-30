import { DRAG_THRESHOLD_PX } from './Slider.constants';

/**
 * Stops the click that ends a drag (AS-12). It watches the pointer on its own, so the
 * answer does not depend on how Draggable orders its events.
 */
export function suppressClickAfterDrag(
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
