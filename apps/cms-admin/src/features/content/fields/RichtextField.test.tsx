import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RichtextField } from './RichtextField';

const saveSpy = vi.hoisted(() => vi.fn<(images: unknown[]) => void>());

const caller = vi.hoisted(() => ({
  isReady: true,
  isReadOnly: false,
  can: (_subject: string, _action: string): boolean => true,
}));

vi.mock('../../access', () => ({ useCallerAccess: () => caller }));

// The menu itself is tested in form-commons; here only the sources passed to it matter.
vi.mock('@abyss/form-commons/richtext-input', () => ({
  RichtextInput: ({
    imageSources,
    gallerySource,
    renderGallery,
    disabled,
    placeholderImageSrc,
  }: {
    disabled?: boolean;
    placeholderImageSrc?: string;
    gallerySource?: (current: unknown[], save: (images: unknown[]) => void) => void;
    renderGallery?: (images: unknown[]) => React.ReactNode;
    imageSources?: {
      upload?: (insert: () => void) => void;
      library?: (insert: () => void) => void;
    };
  }) => (
    <div data-disabled={String(disabled)} data-placeholder={placeholderImageSrc}>
      {imageSources?.upload ? (
        <button onClick={() => imageSources.upload?.(() => {})}>upload</button>
      ) : null}
      {imageSources?.library ? (
        <button onClick={() => imageSources.library?.(() => {})}>library</button>
      ) : null}
      {gallerySource ? (
        <button onClick={() => gallerySource([{ src: 'a' }], saveSpy)}>gallery</button>
      ) : null}
      {renderGallery?.([{ src: 'a' }, { src: 'b' }])}
    </div>
  ),
}));

vi.mock('@abyss/ab-slider/react', () => ({
  ImageGallery: ({ images }: { images: unknown[] }) => (
    <div data-testid="gallery-view">{images.length} images</div>
  ),
}));

vi.mock('../../media', () => ({
  MEDIA_SUBJECT: 'media',
  ImageGalleryDialog: ({
    initialImages,
    canUpload,
    onSave,
  }: {
    initialImages: unknown[];
    canUpload: boolean;
    onSave: (images: unknown[]) => void;
  }) => (
    <div data-testid="gallery-dialog" data-upload={String(canUpload)}>
      {initialImages.length}
      <button onClick={() => onSave([{ src: 'x' }])}>save gallery</button>
    </div>
  ),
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
      <RichtextField
        name="body"
        label="Body"
        labels={{} as never}
        galleryLabels={{}}
        loadingLabel="Loading"
      />
    </QueryClientProvider>,
  );

describe('RichtextField image and gallery sources', () => {
  beforeEach(() => {
    rights(['read', 'create']);
    caller.isReadOnly = false;
  });

  it('is editable and sets no placeholder for a normal caller', async () => {
    const { container } = renderField();
    await screen.findByRole('button', { name: 'library' });
    expect(container.querySelector('[data-disabled]')).toHaveAttribute('data-disabled', 'false');
    expect(container.querySelector('[data-placeholder]')).toBeNull();
  });

  it('is read-only and keeps the API placeholder image for a reviewer', async () => {
    caller.isReadOnly = true;
    const { container } = renderField();
    await screen.findByTestId('insert-dialog');
    const host = container.querySelector('[data-disabled]');
    expect(host).toHaveAttribute('data-disabled', 'true');
    expect(host?.getAttribute('data-placeholder')).toMatch(/\/media-placeholders\/image\.svg$/);
  });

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

  it('shows the gallery button only with media read', async () => {
    renderField();
    expect(await screen.findByRole('button', { name: 'gallery' })).toBeInTheDocument();
    cleanup();
    rights(['create']);
    renderField();
    await screen.findByRole('button', { name: 'upload' });
    expect(screen.queryByRole('button', { name: 'gallery' })).not.toBeInTheDocument();
  });

  it('hands the renderer the images', async () => {
    renderField();
    expect(await screen.findByTestId('gallery-view')).toHaveTextContent('2 images');
  });

  it('opens the gallery dialog with the current images, saves and closes', async () => {
    renderField();
    await userEvent.click(await screen.findByRole('button', { name: 'gallery' }));
    expect(screen.getByTestId('gallery-dialog')).toHaveTextContent('1');
    expect(screen.getByTestId('gallery-dialog')).toHaveAttribute('data-upload', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'save gallery' }));
    expect(saveSpy).toHaveBeenCalledWith([{ src: 'x' }]);
    expect(screen.queryByTestId('gallery-dialog')).not.toBeInTheDocument();
  });
});
