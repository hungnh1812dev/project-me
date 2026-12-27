import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useScreenText } from '@config/locales';
import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';

import { PALETTE_ID_PREFIX } from '../panels/FieldPalette';
import {
  paletteItemLabel,
  paletteItemOfType,
  type FieldTypeName,
} from '../rules/FieldTypes.registry';
import {
  builderKeyboardCoordinates,
  ImmediateKeyboardSensor,
  innermostCollision,
} from './SchemaDragKeyboard.sensors';
import { allowedOwnersOf, isPaletteId, placeOf, type DropPlace } from './SchemaDrop.rules';
import { findField, listOf, type ListOwnerId, type SchemaTree } from './SchemaTree.reducer';

/** Pixels the pointer must travel before a press becomes a drag, so a click still selects or adds. */
const DRAG_ACTIVATION_DISTANCE_PX = 6;

/** Zones are re-measured whenever they change: offering only the lists that take the item reflows the canvas right after pick-up, and rects taken before that left the keyboard target stale under load. */
const DROPPABLE_MEASURING = { droppable: { strategy: MeasuringStrategy.Always } };

const DragTargetsContext = createContext<ReadonlySet<ListOwnerId> | null>(null);

/** Whether the list takes the item being dragged; true while nothing is dragged. */
export const useIsListOffered = (ownerId: ListOwnerId) => {
  const allowedOwners = useContext(DragTargetsContext);
  return allowedOwners === null || allowedOwners.has(ownerId);
};

interface SchemaDragContextProps {
  tree: SchemaTree;
  onAdd: (parentId: ListOwnerId, fieldType: FieldTypeName, index?: number) => void;
  onMove: (fieldId: string, parentId: ListOwnerId, index: number) => void;
  children: ReactNode;
}

/**
 * The one drag and drop context of the builder (SB-5, SB-7): wraps the canvas and the palette,
 * offers only the lists that take the dragged item, and announces each step to screen readers.
 */
export function SchemaDragContext({ tree, onAdd, onMove, children }: SchemaDragContextProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder;
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const focusHandleOf = useRef<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_ACTIVATION_DISTANCE_PX } }),
    useSensor(ImmediateKeyboardSensor, { coordinateGetter: builderKeyboardCoordinates }),
  );
  const allowedOwners = useMemo(
    () => (activeId === null ? null : allowedOwnersOf(tree, activeId)),
    [tree, activeId],
  );

  // Moving a row to another list re-creates it; give keyboard focus back to its handle once dnd-kit has restored its own.
  useEffect(() => {
    const id = focusHandleOf.current;
    if (id === null) return;
    focusHandleOf.current = null;
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-field-drag="${id}"]`)?.focus(),
    );
  });

  const labelOf = (id: UniqueIdentifier) => {
    if (isPaletteId(id)) {
      const item = paletteItemOfType(String(id).slice(PALETTE_ID_PREFIX.length));
      return item === undefined ? String(id) : paletteItemLabel(item, copy);
    }
    return findField(tree.fields, String(id))?.name ?? String(id);
  };

  const placeFor = (event: Pick<DragOverEvent, 'active' | 'over'>): DropPlace | null => {
    const { active, over } = event;
    if (over === null) return null;
    const translated = active.rect.current.translated;
    const isBelowOver =
      translated !== null &&
      translated.top + translated.height / 2 > over.rect.top + over.rect.height / 2;
    const place = placeOf(tree, active.id, over.id, isBelowOver);
    return place !== null && allowedOwners?.has(place.parentId) === true ? place : null;
  };

  const describe = (event: Pick<DragOverEvent, 'active' | 'over'>, place: DropPlace) => {
    const list = listOf(tree, place.parentId) ?? [];
    const isSameList = list.some((field) => field.id === String(event.active.id));
    const listLabel =
      place.parentId === null
        ? copy.fields.rootListLabel
        : copy.fields.listLabel(findField(tree.fields, place.parentId)?.name ?? '');
    const lastIndex = isSameList ? list.length - 1 : list.length;
    return copy.dnd.place(
      Math.min(place.index, lastIndex) + 1,
      list.length + (isSameList ? 0 : 1),
      listLabel,
    );
  };

  const announcements: Announcements = {
    onDragStart: ({ active }) => copy.dnd.pickedUp(labelOf(active.id)),
    onDragOver: (event) => {
      const place = placeFor(event);
      return place === null
        ? copy.dnd.overNothing(labelOf(event.active.id))
        : copy.dnd.over(labelOf(event.active.id), describe(event, place));
    },
    onDragEnd: (event) => {
      const place = placeFor(event);
      return place === null
        ? copy.dnd.droppedNowhere(labelOf(event.active.id))
        : copy.dnd.dropped(labelOf(event.active.id), describe(event, place));
    },
    onDragCancel: ({ active }) => copy.dnd.cancelled(labelOf(active.id)),
  };

  const drop = (event: DragEndEvent) => {
    const place = placeFor(event);
    setActiveId(null);
    if (place === null) return;
    if (isPaletteId(event.active.id)) {
      // The page selects the new field (SB-6).
      onAdd(
        place.parentId,
        String(event.active.id).slice(PALETTE_ID_PREFIX.length) as FieldTypeName,
        place.index,
      );
      return;
    }
    const fieldId = String(event.active.id);
    focusHandleOf.current = fieldId;
    onMove(fieldId, place.parentId, place.index);
  };

  return (
    <DragTargetsContext.Provider value={allowedOwners}>
      <DndContext
        sensors={sensors}
        collisionDetection={innermostCollision}
        measuring={DROPPABLE_MEASURING}
        accessibility={{
          announcements,
          screenReaderInstructions: { draggable: copy.dnd.instructions },
        }}
        onDragStart={({ active }) => setActiveId(active.id)}
        onDragEnd={drop}
        onDragCancel={() => setActiveId(null)}
      >
        {children}
        <DragOverlay dropAnimation={null}>
          {activeId === null ? null : (
            <div className="rounded-control border border-primary bg-card px-3 py-2 text-sm font-medium shadow-overlay">
              {labelOf(activeId)}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </DragTargetsContext.Provider>
  );
}
