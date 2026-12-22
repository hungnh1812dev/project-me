import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Pagination, TABLE_PAGE_SIZES } from './Pagination';

const copy = { label: 'Pages' };

describe('Pagination', () => {
  it('lists the admin page sizes', () => {
    expect(TABLE_PAGE_SIZES).toEqual([10, 20, 50, 100]);
  });

  it('maps meta to the range and enables both directions mid-list', async () => {
    const onPage = vi.fn<(page: number) => void>();
    render(
      <Pagination
        meta={{ page: 2, pageSize: 10, total: 35 }}
        count={10}
        onPage={onPage}
        copy={copy}
      />,
    );
    expect(screen.getByRole('navigation', { name: 'Pages' })).toBeTruthy();
    expect(screen.getByText('11\u201320 of 35')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(onPage.mock.calls).toEqual([[3], [1]]);
  });

  it('disables previous on the first page and next on the last', () => {
    render(
      <Pagination
        meta={{ page: 1, pageSize: 10, total: 4 }}
        count={4}
        onPage={vi.fn<(page: number) => void>()}
        copy={copy}
      />,
    );
    expect(screen.getByRole('button', { name: 'Previous page' }).hasAttribute('disabled')).toBe(
      true,
    );
    expect(screen.getByRole('button', { name: 'Next page' }).hasAttribute('disabled')).toBe(true);
  });

  it('prints the empty-page range', () => {
    render(
      <Pagination
        meta={{ page: 1, pageSize: 10, total: 0 }}
        count={0}
        onPage={vi.fn<(page: number) => void>()}
        copy={copy}
      />,
    );
    expect(screen.getByText('0\u20130 of 0')).toBeTruthy();
  });

  it('shows the rows-per-page and page selects and reports their changes', async () => {
    const onPage = vi.fn<(page: number) => void>();
    const onPageSize = vi.fn<(pageSize: number) => void>();
    render(
      <Pagination
        meta={{ page: 1, pageSize: 20, total: 95 }}
        count={20}
        onPage={onPage}
        copy={copy}
        sizes={TABLE_PAGE_SIZES}
        onPageSize={onPageSize}
      />,
    );
    await userEvent.selectOptions(screen.getByLabelText('Rows per page'), '50');
    await userEvent.selectOptions(screen.getByLabelText('Page'), '3');
    expect(onPageSize).toHaveBeenCalledWith(50);
    expect(onPage).toHaveBeenCalledWith(3);
    expect(screen.getByText('of 5 pages')).toBeTruthy();
  });

  it('omits the rows-per-page select without sizes', () => {
    render(
      <Pagination
        meta={{ page: 1, pageSize: 10, total: 4 }}
        count={4}
        onPage={vi.fn<(page: number) => void>()}
        copy={copy}
      />,
    );
    expect(screen.queryByLabelText('Rows per page')).toBeNull();
  });
});
