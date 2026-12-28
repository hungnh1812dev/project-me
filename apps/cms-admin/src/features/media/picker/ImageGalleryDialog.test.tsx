import {
  RICHTEXT_GALLERY_MAX_IMAGES,
  RICHTEXT_GALLERY_MIN_IMAGES,
} from '@abyss/form-commons/richtext-limits';
import { EN_TEXT } from '@config/locales/en';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import baseUserEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { MediaApi, MediaFile } from '../api/Media.api';
import { MediaApiProvider } from '../api/MediaApi.context';
import { ImageGalleryDialog } from './ImageGalleryDialog';

// Radix marks the dialog `pointer-events: none` under React `act`; a browser is unaffected.
const userEvent = baseUserEvent.setup({ pointerEventsCheck: PointerEventsCheckLevel.Never });

const copy = EN_TEXT.media;
const gallery = copy.picker.gallery;

const photo = (index: number, overrides: Partial<MediaFile> = {}): MediaFile => ({
  id: `f${index}`,
  fileName: `photo-${index}.png`,
  mimeType: 'image/png',
  size: 10,
  width: 1,
  height: 1,
  alt: `Photo ${index}`,
  url: `https://cdn.test/photo-${index}.png`,
  thumbnailUrl: null,
  isReviewerPreset: false,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  sha256: 'abcdef0123456789',
  ...overrides,
});

const LIBRARY_SIZE = RICHTEXT_GALLERY_MAX_IMAGES + 1;
const library = Array.from({ length: LIBRARY_SIZE }, (_, index) => photo(index + 1));

function setup(
  props: {
    canUpload?: boolean;
    initialImages?: { src: string; alt: string; mediaId: string }[];
    uploaded?: MediaFile[];
  } = {},
) {
  const list = vi.fn<MediaApi['list']>(() =>
    Promise.resolve({ data: library, meta: { page: 1, pageSize: 50, total: LIBRARY_SIZE } }),
  );
  const queue = [...(props.uploaded ?? [])];
  const upload = vi.fn<MediaApi['upload']>(() => {
    const next = queue.shift();
    return next ? Promise.resolve(next) : Promise.reject(new Error('no upload left'));
  });
  const onSave = vi.fn<(images: unknown[]) => void>();
  const onClose = vi.fn<() => void>();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MediaApiProvider api={{ list, upload } as unknown as MediaApi}>
        <ImageGalleryDialog
          canUpload={props.canUpload ?? true}
          {...(props.initialImages ? { initialImages: props.initialImages } : {})}
          onSave={onSave}
          onClose={onClose}
        />
      </MediaApiProvider>
    </QueryClientProvider>,
  );
  return { list, upload, onSave, onClose };
}

const cardOf = async (index: number) =>
  screen.findByRole('button', { name: copy.picker.select(`photo-${index}.png`) });
const saveButton = (name: string) => screen.getByRole('button', { name });

describe('ImageGalleryDialog', () => {
  it('enables Insert only from the minimum to the maximum and shows the count', async () => {
    setup();
    expect(saveButton(gallery.insert)).toBeDisabled();
    await userEvent.click(await cardOf(1));
    expect(screen.getByText(gallery.selectedCount(1))).toBeInTheDocument();
    expect(saveButton(gallery.insert)).toBeDisabled();
    await userEvent.click(await cardOf(2));
    expect(RICHTEXT_GALLERY_MIN_IMAGES).toBe(2);
    expect(saveButton(gallery.insert)).toBeEnabled();
    await userEvent.click(await cardOf(2));
    expect(saveButton(gallery.insert)).toBeDisabled();
  });

  it('refuses one more than the maximum with a message and keeps the first twenty', async () => {
    const { onSave } = setup();
    for (let index = 1; index <= LIBRARY_SIZE; index += 1) {
      await userEvent.click(await cardOf(index));
    }
    expect(screen.getByText(gallery.tooMany(RICHTEXT_GALLERY_MAX_IMAGES))).toBeInTheDocument();
    expect(
      screen.getByText(gallery.selectedCount(RICHTEXT_GALLERY_MAX_IMAGES)),
    ).toBeInTheDocument();
    await userEvent.click(saveButton(gallery.insert));
    expect(onSave.mock.calls[0]?.[0]).toHaveLength(RICHTEXT_GALLERY_MAX_IMAGES);
  });

  it('saves the images in selection order with url, alt and id', async () => {
    const { onSave } = setup();
    await userEvent.click(await cardOf(3));
    await userEvent.click(await cardOf(1));
    await userEvent.click(await cardOf(2));
    await userEvent.click(await cardOf(3));
    await userEvent.click(await cardOf(3));
    await userEvent.click(saveButton(gallery.insert));
    expect(onSave).toHaveBeenCalledWith([
      { src: 'https://cdn.test/photo-1.png', alt: 'Photo 1', mediaId: 'f1' },
      { src: 'https://cdn.test/photo-2.png', alt: 'Photo 2', mediaId: 'f2' },
      { src: 'https://cdn.test/photo-3.png', alt: 'Photo 3', mediaId: 'f3' },
    ]);
  });

  it('starts with the images of an edited gallery selected in order and offers Save', async () => {
    const { onSave } = setup({
      initialImages: [
        { src: 'https://cdn.test/photo-5.png', alt: 'Photo 5', mediaId: 'f5' },
        { src: 'https://cdn.test/photo-4.png', alt: 'Photo 4', mediaId: 'f4' },
      ],
    });
    expect(await cardOf(5)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(gallery.selectedCount(2))).toBeInTheDocument();
    await userEvent.click(saveButton(gallery.save));
    expect(onSave.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({ mediaId: 'f5' }),
      expect.objectContaining({ mediaId: 'f4' }),
    ]);
  });

  it('appends several uploaded images after the selection, in upload order', async () => {
    const { onSave, upload } = setup({
      uploaded: [photo(31, { fileName: 'a.png' }), photo(32, { fileName: 'b.png' })],
    });
    await userEvent.click(await cardOf(1));
    await userEvent.click(screen.getByRole('button', { name: gallery.uploadMore }));
    const uploadDialog = await screen.findByRole('dialog', { name: copy.uploadDialog.title });
    await userEvent.upload(within(uploadDialog).getByTestId('upload-dialog-input'), [
      new File(['x'], 'a.png', { type: 'image/png' }),
      new File(['y'], 'b.png', { type: 'image/png' }),
    ]);
    await userEvent.click(
      within(uploadDialog).getByRole('button', { name: copy.uploadDialog.uploadCount(2) }),
    );
    await within(uploadDialog).findByRole('button', { name: copy.uploadDialog.close });
    await userEvent.click(
      within(uploadDialog).getByRole('button', { name: copy.uploadDialog.close }),
    );
    expect(upload).toHaveBeenCalledTimes(2);
    expect(screen.getByText(gallery.selectedCount(3))).toBeInTheDocument();
    await userEvent.click(saveButton(gallery.insert));
    expect(onSave.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({ mediaId: 'f1' }),
      expect.objectContaining({ mediaId: 'f31' }),
      expect.objectContaining({ mediaId: 'f32' }),
    ]);
  });

  it('has no upload button without the right to create media', async () => {
    setup({ canUpload: false });
    await cardOf(1);
    expect(screen.queryByRole('button', { name: gallery.uploadMore })).not.toBeInTheDocument();
  });

  it('lists images only and closes on Cancel', async () => {
    const { list, onClose } = setup();
    await cardOf(1);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ mimeType: 'image/*' }));
    await userEvent.click(screen.getByRole('button', { name: gallery.cancel }));
    expect(onClose).toHaveBeenCalled();
  });
});
