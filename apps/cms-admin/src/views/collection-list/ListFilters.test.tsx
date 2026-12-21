import { useState } from 'react';
import { EN_TEXT } from '@config/locales/en';
import { MAX_LIST_FILTERS } from '@features/content/Content.constants';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  changeFilterColumn,
  changeFilterMethod,
  newFilterRow,
  type FilterColumn,
  type FilterRow,
} from './ListFilter.rules';
import { ListFilters } from './ListFilters';
import type { FilterRowChange } from './useCollectionList';

const filters = EN_TEXT.content.collection.filters;
const COLUMNS: FilterColumn[] = [
  { key: 'id', kind: 'number' },
  { key: 'title', kind: 'text' },
  { key: 'featured', kind: 'choice' },
  { key: 'publishState', kind: 'choice' },
  { key: 'updatedAt', kind: 'datetime' },
];

function applyChange(row: FilterRow, change: FilterRowChange): FilterRow {
  if ('join' in change) return { ...row, join: change.join };
  if ('methodId' in change) return changeFilterMethod(row, change.methodId);
  if ('values' in change) return { ...row, values: change.values };
  const from = COLUMNS.find((column) => column.key === row.columnKey);
  const to = COLUMNS.find((column) => column.key === change.columnKey);
  return from === undefined || to === undefined ? row : changeFilterColumn(row, from, to);
}

function Harness({
  initial = [],
  refusal = null,
}: {
  initial?: FilterRow[];
  refusal?: string | null;
}) {
  const [rows, setRows] = useState<readonly FilterRow[]>(initial);
  const [count, setCount] = useState(initial.length);
  return (
    <ListFilters
      columns={COLUMNS}
      rows={rows}
      canAdd={rows.length < MAX_LIST_FILTERS}
      refusal={refusal}
      onAdd={() => {
        const first = COLUMNS[0];
        if (first === undefined) return;
        setCount(count + 1);
        setRows([...rows, newFilterRow(`f${count + 1}`, first, 'and')]);
      }}
      onChange={(id, change) =>
        setRows(rows.map((row) => (row.id === id ? applyChange(row, change) : row)))
      }
      onRemove={(id) => setRows(rows.filter((row) => row.id !== id))}
      onClear={() => setRows([])}
    />
  );
}

const titleRow = (id: string, join: 'and' | 'or', value = 'a'): FilterRow => ({
  id,
  join,
  columnKey: 'title',
  methodId: 'contains',
  values: [value],
});

describe('ListFilters', () => {
  it('adds a row, moves focus to it and marks it incomplete until it has a value', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.queryByRole('button', { name: filters.clear })).toBeNull();
    await user.click(screen.getByRole('button', { name: filters.add }));
    const row = screen.getByRole('group', { name: filters.rowLabel(1) });
    expect(within(row).getByRole('combobox', { name: /Filter 1, Column/ })).toHaveFocus();
    expect(within(row).getByText(filters.incomplete)).toBeInTheDocument();
    await user.type(within(row).getByRole('spinbutton'), '7');
    expect(within(row).queryByText(filters.incomplete)).toBeNull();
  });

  it('removes a row and moves focus back to Add filter', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[titleRow('f1', 'and')]} />);
    await user.click(screen.getByRole('button', { name: filters.remove(1) }));
    expect(screen.queryByRole('group', { name: filters.rowLabel(1) })).toBeNull();
    expect(screen.getByRole('button', { name: filters.add })).toHaveFocus();
  });

  it('clears every row', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[titleRow('f1', 'and'), titleRow('f2', 'or')]} />);
    await user.click(screen.getByRole('button', { name: filters.clear }));
    expect(screen.queryByRole('group', { name: filters.rowLabel(1) })).toBeNull();
  });

  it('keeps Add filter unavailable at the limit and says why', async () => {
    const user = userEvent.setup();
    const full = Array.from({ length: MAX_LIST_FILTERS }, (_, index) =>
      titleRow(`f${index}`, 'and'),
    );
    render(<Harness initial={full} />);
    const add = screen.getByRole('button', { name: filters.add });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    await user.click(add);
    expect(screen.getAllByRole('group', { name: /^Filter \d+$/ })).toHaveLength(MAX_LIST_FILTERS);
    await user.tab({ shift: true });
    await user.tab();
    expect(add).toHaveFocus();
    expect((await screen.findAllByText(filters.addLimit(MAX_LIST_FILTERS))).length).toBeGreaterThan(
      0,
    );
  });

  it('shows a connector from the second row and groups rows: an OR starts a new group', async () => {
    const user = userEvent.setup();
    render(
      <Harness initial={[titleRow('f1', 'and'), titleRow('f2', 'and'), titleRow('f3', 'and')]} />,
    );
    expect(screen.queryByRole('combobox', { name: /Filter 1, Joined/ })).toBeNull();
    expect(screen.getAllByRole('group', { name: /^Group/ })).toHaveLength(1);
    await user.selectOptions(screen.getByRole('combobox', { name: /Filter 3, Joined/ }), 'or');
    const groups = screen.getAllByRole('group', { name: /^Group/ });
    expect(groups).toHaveLength(2);
    expect(within(groups[0] as HTMLElement).getAllByRole('group')).toHaveLength(2);
    expect(within(groups[1] as HTMLElement).getAllByRole('group')).toHaveLength(1);
  });

  it('offers the methods of the column kind and a select of values for Status', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[titleRow('f1', 'and')]} />);
    const row = screen.getByRole('group', { name: filters.rowLabel(1) });
    await user.selectOptions(within(row).getByRole('combobox', { name: /Column/ }), 'publishState');
    const options = within(within(row).getByRole('combobox', { name: /Value/ })).getAllByRole(
      'option',
    );
    expect(options.map((option) => option.textContent)).toEqual([
      filters.choiceAny,
      EN_TEXT.content.publishState.draft,
      EN_TEXT.content.publishState.modified,
      EN_TEXT.content.publishState.published,
    ]);
  });

  it('asks for two days on "between" of a date column', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[titleRow('f1', 'and')]} />);
    const row = screen.getByRole('group', { name: filters.rowLabel(1) });
    await user.selectOptions(within(row).getByRole('combobox', { name: /Column/ }), 'updatedAt');
    expect(within(row).getAllByLabelText(/Value/)).toHaveLength(1);
    await user.selectOptions(within(row).getByRole('combobox', { name: /Method/ }), 'between');
    expect(within(row).getByLabelText(/From/)).toBeInTheDocument();
    expect(within(row).getByLabelText(/To/)).toBeInTheDocument();
  });

  it('limits the value length', () => {
    render(<Harness initial={[titleRow('f1', 'and')]} />);
    expect(screen.getByRole('textbox', { name: /Value/ })).toHaveAttribute('maxlength', '255');
  });

  it('shows the refusal message under the bar', () => {
    render(<Harness refusal="That filter is not allowed." />);
    expect(screen.getByText('That filter is not allowed.')).toBeInTheDocument();
  });

  it('reports a typed value through onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(id: string, change: FilterRowChange) => void>();
    render(
      <ListFilters
        columns={COLUMNS}
        rows={[titleRow('f1', 'and', '')]}
        canAdd
        refusal={null}
        onAdd={vi.fn<() => void>()}
        onChange={onChange}
        onRemove={vi.fn<(id: string) => void>()}
        onClear={vi.fn<() => void>()}
      />,
    );
    await user.type(screen.getByRole('textbox', { name: /Value/ }), 'x');
    expect(onChange).toHaveBeenCalledWith('f1', { values: ['x'] });
  });
});
