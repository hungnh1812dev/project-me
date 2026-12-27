import { useEffect, useRef, type ReactNode } from 'react';
import {
  Button,
  FormAlert,
  IconButton,
  Input,
  NativeSelect,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@abyss/form-commons';
import { useScreenText } from '@config/locales';
import {
  LIST_FILTER_METHODS,
  LIST_FILTER_VALUE_MAX_LENGTH,
  LIST_ID_KEY,
  LIST_PUBLISH_STATE_KEY,
  LIST_UPDATED_KEY,
  MAX_LIST_FILTERS,
} from '@features/content/Content.constants';
import { Plus, X } from 'lucide-react';

import {
  filterGroupsOf,
  isFilterRowComplete,
  valueInputCountOf,
  type FilterColumn,
  type FilterRow,
} from './ListFilter.rules';
import type { FilterRowChange } from './useCollectionList';

const PUBLISH_STATES = ['draft', 'modified', 'published'] as const;
const BOOLEAN_VALUES = ['true', 'false'] as const;

const TEXT_INPUT_KINDS: Readonly<Record<string, 'text' | 'number' | 'date'>> = {
  text: 'text',
  number: 'number',
  date: 'date',
  datetime: 'date',
};

/** One 48 px line whose children share a cell, so swapping them never moves the table. */
export const LIST_TOOLBAR_CLASSES =
  'grid min-h-12 grid-cols-[minmax(0,1fr)] items-center *:col-start-1 *:row-start-1';

export interface ListFiltersProps {
  columns: readonly FilterColumn[];
  rows: readonly FilterRow[];
  canAdd: boolean;
  /** The message of a refused filter, shown under the bar. */
  refusal: string | null;
  onAdd: () => void;
  onChange: (id: string, change: FilterRowChange) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  /** The bulk action bar; while rows are selected it covers the bar's buttons, conditions stay below. */
  bulkBar?: ReactNode;
  isCovered?: boolean;
}

/**
 * The "Filters" bar above the collection table (CE-21): one row per condition, grouped
 * as the API reads them (rows joined by AND sit together, an OR starts a new group).
 */
export function ListFilters({
  columns,
  rows,
  canAdd,
  refusal,
  onAdd,
  onChange,
  onRemove,
  onClear,
  bulkBar,
  isCovered = false,
}: ListFiltersProps) {
  const text = useScreenText('content').content;
  const copy = text.collection;
  const publishStateText = text.publishState;
  const filters = copy.filters;
  const barRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const isFocusingNewRow = useRef(false);

  useEffect(() => {
    if (!isFocusingNewRow.current || rows.length === 0) return;
    isFocusingNewRow.current = false;
    const rowElements = barRef.current?.querySelectorAll<HTMLElement>('[data-filter-row]');
    rowElements?.[rowElements.length - 1]?.querySelector<HTMLElement>('select')?.focus();
  }, [rows.length]);

  const columnOf = (key: string) => columns.find((column) => column.key === key);
  const labelOfColumn = (key: string) =>
    key === LIST_ID_KEY
      ? copy.columns.id
      : key === LIST_PUBLISH_STATE_KEY
        ? copy.columns.status
        : key === LIST_UPDATED_KEY
          ? copy.columns.updated
          : key;

  const choicesOf = (column: FilterColumn): { value: string; label: string }[] =>
    column.key === LIST_PUBLISH_STATE_KEY
      ? PUBLISH_STATES.map((state) => ({ value: state, label: publishStateText[state] }))
      : BOOLEAN_VALUES.map((value) => ({
          value,
          label: value === 'true' ? copy.yes : copy.no,
        }));

  const renderValueControls = (row: FilterRow, column: FilterColumn, name: string): ReactNode => {
    const count = valueInputCountOf(row.methodId);
    if (column.kind === 'choice') {
      return (
        <NativeSelect
          aria-label={`${name}, ${filters.value}`}
          value={row.values[0] ?? ''}
          onChange={(event) => onChange(row.id, { values: [event.target.value] })}
        >
          <option value="">{filters.choiceAny}</option>
          {choicesOf(column).map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </NativeSelect>
      );
    }
    const inputKind = TEXT_INPUT_KINDS[column.kind] ?? 'text';
    return (
      <div className="flex min-w-0 flex-wrap gap-2">
        {Array.from({ length: count }, (_, index) => (
          <Input
            key={index}
            type={inputKind}
            {...(inputKind === 'number' ? { step: 'any' } : {})}
            maxLength={LIST_FILTER_VALUE_MAX_LENGTH}
            aria-label={
              count === 1
                ? `${name}, ${filters.value}`
                : `${name}, ${index === 0 ? filters.valueFrom : filters.valueTo}`
            }
            className="min-w-0 flex-1 basis-32"
            value={row.values[index] ?? ''}
            onChange={(event) => {
              const next = Array.from({ length: count }, (_value, at) => row.values[at] ?? '');
              next[index] = event.target.value;
              onChange(row.id, { values: next });
            }}
          />
        ))}
      </div>
    );
  };

  const renderRow = (row: FilterRow, position: number) => {
    const column = columnOf(row.columnKey);
    if (column === undefined) return null;
    const name = filters.rowLabel(position);
    const isIncomplete = !isFilterRowComplete(row, column);
    return (
      <fieldset
        key={row.id}
        data-filter-row
        aria-label={name}
        className={`m-0 grid min-w-0 gap-2 rounded-control border p-2 md:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)_auto] md:items-start ${
          isIncomplete ? 'border-dashed border-warning bg-warning-soft/40' : 'border-transparent'
        }`}
      >
        {position === 1 ? (
          <span aria-hidden="true" className="hidden md:block" />
        ) : (
          <NativeSelect
            aria-label={`${name}, ${filters.join}`}
            value={row.join}
            onChange={(event) =>
              onChange(row.id, { join: event.target.value === 'or' ? 'or' : 'and' })
            }
          >
            <option value="and">{filters.joins.and}</option>
            <option value="or">{filters.joins.or}</option>
          </NativeSelect>
        )}
        <NativeSelect
          aria-label={`${name}, ${filters.column}`}
          value={row.columnKey}
          onChange={(event) => onChange(row.id, { columnKey: event.target.value })}
        >
          {columns.map((candidate) => (
            <option key={candidate.key} value={candidate.key}>
              {labelOfColumn(candidate.key)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={`${name}, ${filters.method}`}
          value={row.methodId}
          onChange={(event) => onChange(row.id, { methodId: event.target.value })}
        >
          {LIST_FILTER_METHODS[column.kind].map((method) => (
            <option key={method.id} value={method.id}>
              {filters.methods[method.copyKey] ?? method.id}
            </option>
          ))}
        </NativeSelect>
        <div className="grid min-w-0 gap-1">
          {renderValueControls(row, column, name)}
          {isIncomplete ? (
            <span className="text-xs font-medium text-warning-strong">{filters.incomplete}</span>
          ) : null}
        </div>
        <IconButton
          type="button"
          variant="ghost"
          label={filters.remove(position)}
          onClick={() => {
            onRemove(row.id);
            addRef.current?.focus();
          }}
        >
          <X aria-hidden="true" />
        </IconButton>
      </fieldset>
    );
  };

  const positionOf = new Map(rows.map((row, index) => [row.id, index + 1]));
  return (
    <section aria-label={filters.heading} className="grid gap-3" ref={barRef}>
      <div className={LIST_TOOLBAR_CLASSES}>
        <div
          inert={isCovered}
          className={`flex min-w-0 flex-wrap items-center gap-2 ${isCovered ? 'invisible' : ''}`}
        >
          <h2 className="m-0 mr-2 text-sm font-semibold text-foreground">{filters.heading}</h2>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                ref={addRef}
                type="button"
                size="sm"
                aria-disabled={!canAdd}
                className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                onClick={() => {
                  if (!canAdd) return;
                  isFocusingNewRow.current = true;
                  onAdd();
                }}
              >
                <Plus aria-hidden="true" />
                {filters.add}
              </Button>
            </TooltipTrigger>
            {canAdd ? null : <TooltipContent>{filters.addLimit(MAX_LIST_FILTERS)}</TooltipContent>}
          </Tooltip>
          {rows.length === 0 ? null : (
            <Button type="button" size="sm" variant="ghost" onClick={onClear}>
              {filters.clear}
            </Button>
          )}
        </div>
        {bulkBar}
      </div>
      {filterGroupsOf(rows).map((group, groupIndex) => (
        <fieldset
          key={group[0]?.id ?? groupIndex}
          aria-label={filters.groupLabel(groupIndex + 1)}
          className="m-0 grid min-w-0 gap-1 rounded-control border border-border bg-muted/40 p-1"
        >
          {group.map((row) => renderRow(row, positionOf.get(row.id) ?? 0))}
        </fieldset>
      ))}
      {refusal === null ? null : <FormAlert tone="error">{refusal}</FormAlert>}
    </section>
  );
}
