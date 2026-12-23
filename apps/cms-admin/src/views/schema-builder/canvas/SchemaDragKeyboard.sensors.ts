import {
  closestCenter,
  KeyboardCode,
  KeyboardSensor,
  pointerWithin,
  type CollisionDetection,
  type KeyboardCoordinateGetter,
  type KeyboardSensorProps,
} from '@dnd-kit/core';

import { LIST_ID_PREFIX } from './SchemaDrop.rules';

/** The pointer picks the innermost zone it is in (a component's list over the component row); the keyboard falls back to the closest centre. */
export const innermostCollision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  if (within.length === 0) return closestCenter(args);
  const area = (collision: (typeof within)[number]) => {
    const rect = args.droppableRects.get(collision.id);
    return rect === undefined ? 0 : rect.width * rect.height;
  };
  return [...within].sort((a, b) => area(a) - area(b));
};

const ARROW_DIRECTIONS: Record<string, { x: number; y: number }> = {
  [KeyboardCode.Up]: { x: 0, y: -1 },
  [KeyboardCode.Down]: { x: 0, y: 1 },
  [KeyboardCode.Left]: { x: -1, y: 0 },
  [KeyboardCode.Right]: { x: 1, y: 0 },
};

const isPointInRect = (
  point: { x: number; y: number },
  rect: { left: number; right: number; top: number; bottom: number },
) => rect.left <= point.x && point.x <= rect.right && rect.top <= point.y && point.y <= rect.bottom;

/**
 * Nothing lies further in the arrow's direction from inside a nested list: step out to the smallest
 * zone that encloses the dragged item and is larger than the one it is over (an empty component box
 * to the list that holds it), whose centre may sit behind the item.
 */
function enclosingListCentre(
  {
    active,
    droppableRects,
    droppableContainers,
    over,
  }: Parameters<KeyboardCoordinateGetter>[1]['context'],
  from: { x: number; y: number },
): { x: number; y: number } | null {
  const overRect = over === null ? undefined : droppableRects.get(over.id);
  if (overRect === undefined) return null;
  let enclosing: { x: number; y: number; area: number } | null = null;
  for (const container of droppableContainers.getEnabled()) {
    const rect = droppableRects.get(container.id);
    if (rect === undefined || container.id === over?.id || container.id === active?.id) continue;
    const area = rect.width * rect.height;
    if (!isPointInRect(from, rect) || area <= overRect.width * overRect.height) continue;
    if (enclosing === null || area < enclosing.area) {
      enclosing = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, area };
    }
  }
  return enclosing;
}

/**
 * Arrow keys step the dragged item (palette item or field) to the nearest enabled place in that direction
 * (rows, lists and empty component boxes alike); the sortable getter skipped empty component boxes in the
 * production build. An item still away from the place it is announced over (a palette item, matched by
 * closest centre at pick-up) first moves onto that place, so the next arrow steps from where the user
 * was told it is, not from the palette.
 */
export const builderKeyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const { active, collisionRect, droppableRects, droppableContainers, over } = args.context;
  const direction = ARROW_DIRECTIONS[event.code];
  if (active === null || direction === undefined || !collisionRect) return undefined;
  event.preventDefault();
  const from = {
    x: collisionRect.left + collisionRect.width / 2,
    y: collisionRect.top + collisionRect.height / 2,
  };
  const overRect = over === null ? undefined : droppableRects.get(over.id);
  if (overRect !== undefined && !isPointInRect(from, overRect)) {
    return {
      x: overRect.left + overRect.width / 2 - collisionRect.width / 2,
      y: overRect.top + overRect.height / 2 - collisionRect.height / 2,
    };
  }
  let nearest: { x: number; y: number; distance: number } | null = null;
  for (const container of droppableContainers.getEnabled()) {
    const rect = droppableRects.get(container.id);
    if (rect === undefined || container.id === over?.id || container.id === active.id) continue;
    const centre = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const step = (centre.x - from.x) * direction.x + (centre.y - from.y) * direction.y;
    if (step <= 0) continue;
    const distance = Math.hypot(centre.x - from.x, centre.y - from.y);
    if (nearest === null || distance < nearest.distance) nearest = { ...centre, distance };
  }
  // Only an empty list zone steps out; the first or last row of a list stays where it is.
  const isOverListZone = String(over?.id).startsWith(LIST_ID_PREFIX);
  const target = nearest ?? (isOverListZone ? enclosingListCentre(args.context, from) : null);
  return target === null
    ? undefined
    : {
        x: target.x - collisionRect.width / 2,
        y: target.y - collisionRect.height / 2,
      };
};

/** The private members of dnd-kit 6.3 KeyboardSensor that ImmediateKeyboardSensor wraps. */
interface KeyboardSensorInternals {
  listeners: { add(eventName: string, handler: (event: Event) => void): void };
  handleKeyDown: (event: Event) => void;
  detach: () => void;
}

/**
 * dnd-kit's KeyboardSensor starts listening for keys in a setTimeout, so the key that picked the item
 * up does not drop it again. Chrome runs queued key presses before that timer when the main thread is
 * busy (the production build right after pick-up), so an arrow or Escape pressed then was lost and the
 * drag stayed where it began. This sensor listens at once, skipping only the pick-up key; the sensor's
 * own timer later adds the same listener again, which the DOM ignores.
 */
export class ImmediateKeyboardSensor extends KeyboardSensor {
  constructor(props: KeyboardSensorProps) {
    super(props);
    const sensor = this as unknown as KeyboardSensorInternals;
    const handleKeyDown = sensor.handleKeyDown;
    const detach = sensor.detach.bind(this);
    let isListening = true;
    const handleKeyAfterPickUp = (event: Event) => {
      if (isListening && event !== props.event) handleKeyDown(event);
    };
    sensor.handleKeyDown = handleKeyAfterPickUp;
    // A drag ended before the sensor's timer fired gets the listener added after detach; remove it once more after that timer.
    sensor.detach = () => {
      isListening = false;
      detach();
      setTimeout(detach);
    };
    sensor.listeners.add('keydown', handleKeyAfterPickUp);
  }
}
