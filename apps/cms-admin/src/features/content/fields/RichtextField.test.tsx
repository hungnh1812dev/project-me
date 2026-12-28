import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RichtextField } from './RichtextField';

const caller = vi.hoisted(() => ({
  isReady: true,
  can: (_subject: string, _action: string): boolean => true,
}));

vi.mock('../../access', () => ({ useCallerAccess: () => caller }));

// The menu itself is tested in form-commons; here only the sources passed to it matter.
vi.mock('@abyss/form-commons/richtext-input', () => ({
  RichtextInput: ({
    imageSources,
  }: {
    imageSources?: {
      upload?: (insert: () => void) => void;
      library?: (insert: () => void) => void;
    };
  }) => (
    <div>
      {imageSources?.upload ? (
        <button onClick={() => imageSources.upload?.(() => {})}>upload</button>
      ) : null}
      {imageSources?.library ? (
        <button onClick={() => imageSources.library?.(() => {})}>library</button>
      ) : null}
    </div>
  ),
}));

vi.mock('../../media', () => ({
  MEDIA_SUBJECT: 'media',
  ImageInsertDialog: ({ source }: { source: string | null }) => (
    <div data-testid="insert-dialog">{source ?? 'closed'}</div>
  ),
}));

const rights = (granted: readonly string[]) => {
  caller.can = (_subject, action) => granted.includes(action);
};

const renderField = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RichtextField name="body" label="Body" labels={{} as never} loadingLabel="Loading" />
    </QueryClientProvider>,
  );

describe('RichtextField image sources', () => {
  beforeEach(() => rights(['read', 'create']));

  it('passes both sources with media read and create', async () => {
    renderField();
    expect(await screen.findByRole('button', { name: 'upload' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'library' })).toBeInTheDocument();
  });

  it('passes library only with media read', async () => {
    rights(['read']);
    renderField();
    expect(await screen.findByRole('button', { name: 'library' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'upload' })).not.toBeInTheDocument();
  });

  it('passes upload only with media create', async () => {
    rights(['create']);
    renderField();
    expect(await screen.findByRole('button', { name: 'upload' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'library' })).not.toBeInTheDocument();
  });

  it('passes neither source without a media right', async () => {
    rights([]);
    renderField();
    expect(await screen.findByTestId('insert-dialog')).toHaveTextContent('closed');
    expect(screen.queryByRole('button', { name: 'upload' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'library' })).not.toBeInTheDocument();
  });

  it('opens the dialog with the requested source', async () => {
    renderField();
    await userEvent.click(await screen.findByRole('button', { name: 'library' }));
    expect(screen.getByTestId('insert-dialog')).toHaveTextContent('library');
  });
});
