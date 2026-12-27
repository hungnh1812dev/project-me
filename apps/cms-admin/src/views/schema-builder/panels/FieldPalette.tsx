import { useRef } from 'react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
} from '@abyss/form-commons';
import { useScreenText } from '@config/locales';
import { useDraggable } from '@dnd-kit/core';
import { GripVertical, Plus, type LucideIcon } from 'lucide-react';

import {
  COMPONENT_FIELD_TYPE,
  paletteItemLabel,
  paletteItems,
  type FieldTypeName,
  type PaletteItem,
} from '../rules/FieldTypes.registry';

interface FieldPaletteProps {
  /** Component is left out where a new component would pass the depth limit (SB-7). */
  canAddComponent: boolean;
  onPick: (fieldType: FieldTypeName) => void;
}

/** Draggable ids of palette items are this prefix plus the field type; field ids never start with it. */
export const PALETTE_ID_PREFIX = 'palette:';

const offeredItems = (canAddComponent: boolean): PaletteItem[] =>
  paletteItems().filter((item) => canAddComponent || item.defaultType !== COMPONENT_FIELD_TYPE);

/** One item per field type or group; picking one adds a field at the end of the top level (SB-4). */
export function FieldPalette({ canAddComponent, onPick }: FieldPaletteProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder;
  return (
    <section aria-labelledby="schema-palette-heading" className="grid gap-3">
      <div className="grid gap-1">
        <h2 id="schema-palette-heading" className="m-0 text-base leading-6 font-medium">
          {copy.fields.paletteHeading}
        </h2>
        <p className="m-0 text-sm text-muted-foreground">{copy.fields.paletteHint}</p>
      </div>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),1fr))] gap-2 p-0">
        {offeredItems(canAddComponent).map((item) => (
          <PaletteItemRow
            key={item.defaultType}
            type={item.defaultType}
            icon={item.icon}
            label={paletteItemLabel(item, copy)}
            onPick={onPick}
          />
        ))}
      </ul>
    </section>
  );
}

interface PaletteItemProps {
  type: FieldTypeName;
  icon: LucideIcon;
  label: string;
  onPick: (fieldType: FieldTypeName) => void;
}

/** The pick button plus a drag handle: the button keeps its plain click, the handle starts a drag. */
function PaletteItemRow({ type, icon: Icon, label, onPick }: PaletteItemProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: `${PALETTE_ID_PREFIX}${type}`,
  });
  return (
    <li
      ref={setNodeRef}
      className={`flex items-center gap-1 rounded-control border border-border bg-card p-1 transition-colors hover:border-input ${isDragging ? 'opacity-60 ring-2 ring-primary' : ''}`}
    >
      <IconButton
        ref={setActivatorNodeRef}
        type="button"
        variant="ghost"
        label={copy.dnd.paletteHandle(label)}
        className="cursor-grab touch-none"
        {...attributes}
        {...listeners}
      >
        <GripVertical aria-hidden="true" />
      </IconButton>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="min-w-0 flex-1 justify-start px-2"
        onClick={() => onPick(type)}
      >
        <Icon aria-hidden="true" />
        {label}
      </Button>
    </li>
  );
}

interface AddFieldMenuProps extends FieldPaletteProps {
  /** Names the list the menu adds to when it is not the top level. */
  ownerName?: string;
}

/** The palette as the "Add field" menu of one list. */
export function AddFieldMenu({ ownerName, canAddComponent, onPick }: AddFieldMenuProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder;
  const isPicked = useRef(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="sm"
          aria-label={ownerName === undefined ? undefined : copy.fields.addFieldTo(ownerName)}
        >
          <Plus aria-hidden="true" />
          {copy.fields.addField}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        onCloseAutoFocus={(event) => {
          // A pick opens the properties popup, which owns focus; Escape returns it to the trigger.
          // Focus the user already moved elsewhere during the close tick is kept.
          if (isPicked.current || document.activeElement !== document.body) event.preventDefault();
          isPicked.current = false;
        }}
      >
        {offeredItems(canAddComponent).map((item) => (
          <DropdownMenuItem
            key={item.defaultType}
            onSelect={() => {
              isPicked.current = true;
              onPick(item.defaultType);
            }}
          >
            <item.icon aria-hidden="true" />
            {paletteItemLabel(item, copy)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
