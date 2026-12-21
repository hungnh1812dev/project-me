import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { TablePagination } from './TablePagination';

const LABELS = {
  nav: 'Pages',
  previous: 'Previous',
  next: 'Next',
  range: (from: number, to: number, total: number) => `${from}-${to} of ${total}`,
};

const FULL_LABELS = {
  ...LABELS,
  rowsPerPage: 'Rows per page',
  pageSelect: { label: 'Page', of: (totalPages: number) => `of ${totalPages} pages` },
};

describe('TablePagination', () => {
  it('shows the range and goes to the next page', async () => {
    const onPageChange = vi.fn<(page: number) => void>();
    render(
      <TablePagination
        page={1}
        pageSize={20}
        total={45}
        count={20}
        onPageChange={onPageChange}
        labels={LABELS}
      />,
    );
    expect(screen.getByText('1-20 of 45')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('disables next on the last page and handles a short page', async () => {
    const onPageChange = vi.fn<(page: number) => void>();
    render(
      <TablePagination
        page={3}
        pageSize={20}
        total={45}
        count={5}
        onPageChange={onPageChange}
        labels={LABELS}
      />,
    );
    expect(screen.getByText('41-45 of 45')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('shows 0 of 0 when empty', () => {
    render(
      <TablePagination
        page={1}
        pageSize={20}
        total={0}
        count={0}
        onPageChange={() => undefined}
        labels={LABELS}
      />,
    );
    expect(screen.getByText('0-0 of 0')).toBeInTheDocument();
  });

  it('shows no select without the new props', () => {
    render(
      <TablePagination
        page={1}
        pageSize={20}
        total={45}
        count={20}
        onPageChange={() => undefined}
        labels={LABELS}
      />,
    );
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('shows the page size and reports a change', async () => {
    const onPageSizeChange = vi.fn<(pageSize: number) => void>();
    render(
      <TablePagination
        page={1}
        pageSize={20}
        total={95}
        count={20}
        onPageChange={() => undefined}
        pageSizeOptions={[10, 20, 50]}
        onPageSizeChange={onPageSizeChange}
        labels={FULL_LABELS}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Rows per page' });
    expect(select).toHaveValue('20');
    await userEvent.selectOptions(select, '50');
    expect(onPageSizeChange).toHaveBeenCalledWith(50);
  });

  it('lists every page in the page select and opens the chosen one', async () => {
    const onPageChange = vi.fn<(page: number) => void>();
    render(
      <TablePagination
        page={2}
        pageSize={20}
        total={95}
        count={20}
        onPageChange={onPageChange}
        labels={FULL_LABELS}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Page' });
    expect(within(select).getAllByRole('option')).toHaveLength(5);
    expect(select).toHaveValue('2');
    expect(screen.getByText('of 5 pages')).toBeInTheDocument();
    await userEvent.selectOptions(select, '3');
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('shows the page select disabled with one page or none', () => {
    const { rerender } = render(
      <TablePagination
        page={1}
        pageSize={20}
        total={5}
        count={5}
        onPageChange={() => undefined}
        labels={FULL_LABELS}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Page' })).toBeDisabled();
    expect(screen.getByText('of 1 pages')).toBeInTheDocument();
    rerender(
      <TablePagination
        page={1}
        pageSize={20}
        total={0}
        count={0}
        onPageChange={() => undefined}
        labels={FULL_LABELS}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Page' })).toBeDisabled();
  });

  it('moves focus to the other step button when the pressed one becomes disabled', async () => {
    function Harness() {
      const [page, setPage] = useState(2);
      return (
        <TablePagination
          page={page}
          pageSize={20}
          total={45}
          count={page === 3 ? 5 : 20}
          onPageChange={setPage}
          labels={LABELS}
        />
      );
    }
    render(<Harness />);
    const user = userEvent.setup();
    screen.getByRole('button', { name: 'Next' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Previous' })).toHaveFocus();
  });
});
