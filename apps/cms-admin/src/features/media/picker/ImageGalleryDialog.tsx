import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormAlert,
} from '@abyss/form-commons';
import type { RichtextImage } from '@abyss/form-commons/richtext-input';
import {
  RICHTEXT_GALLERY_MAX_IMAGES,
  RICHTEXT_GALLERY_MIN_IMAGES,
} from '@abyss/form-commons/richtext-limits';
import { useScreenText } from '@config/locales';
import { useQueryClient } from '@tanstack/react-query';

import type { MediaFile } from '../api/Media.api';
import { MEDIA_QUERY_KEY } from '../api/Media.queries';
import { MEDIA_IMAGE_MIME_TYPES } from '../Media.constants';
import { UploadDialog } from '../upload/UploadDialog';
import { PickerLibrary } from './MediaPickerDialog';

const IMAGE_PREFIX = 'image/';

/** A chosen library image, kept with what the editor stores for it. */
interface ChosenImage {
  mediaId: string;
  src: string;
  alt: string;
}

function toChosen(file: MediaFile): ChosenImage {
  return { mediaId: file.id, src: file.url, alt: file.alt ?? '' };
}

function chosenOf(images: readonly RichtextImage[]): ChosenImage[] {
  return images.flatMap(({ mediaId, src, alt }) =>
    mediaId === undefined ? [] : [{ mediaId, src, alt }],
  );
}

/**
 * The gallery dialog (RT-5): library images, picked in order, 2 to 20 of them. Mount it while the
 * dialog is wanted; `initialImages` (a gallery being edited) start selected in their order.
 */
export function ImageGalleryDialog({
  initialImages = [],
  canUpload,
  onSave,
  onClose,
}: {
  initialImages?: readonly RichtextImage[];
  /** The caller may create media: show "Upload new images". */
  canUpload: boolean;
  onSave: (images: RichtextImage[]) => void;
  onClose: () => void;
}) {
  const copy = useScreenText('media').media.picker.gallery;
  const queryClient = useQueryClient();
  const isEditing = initialImages.length > 0;
  const [chosen, setChosen] = useState<ChosenImage[]>(() => chosenOf(initialImages));
  const [isTooMany, setIsTooMany] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const toggle = (file: MediaFile) => {
    if (chosen.some((image) => image.mediaId === file.id)) {
      setChosen(chosen.filter((image) => image.mediaId !== file.id));
      setIsTooMany(false);
    } else if (chosen.length >= RICHTEXT_GALLERY_MAX_IMAGES) {
      setIsTooMany(true);
    } else {
      setChosen([...chosen, toChosen(file)]);
      setIsTooMany(false);
    }
  };

  const appendUploaded = (files: MediaFile[]) => {
    void queryClient.invalidateQueries({ queryKey: MEDIA_QUERY_KEY });
    const images = files.filter((file) => file.mimeType.startsWith(IMAGE_PREFIX));
    setChosen((current) => {
      const known = new Set(current.map((image) => image.mediaId));
      const fresh = images.filter((file) => !known.has(file.id)).map(toChosen);
      const room = RICHTEXT_GALLERY_MAX_IMAGES - current.length;
      if (fresh.length > room) setIsTooMany(true);
      return [...current, ...fresh.slice(0, Math.max(room, 0))];
    });
  };

  const canSave =
    chosen.length >= RICHTEXT_GALLERY_MIN_IMAGES && chosen.length <= RICHTEXT_GALLERY_MAX_IMAGES;

  return (
    <>
      <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>
              {copy.limitsHint(`${RICHTEXT_GALLERY_MIN_IMAGES} to ${RICHTEXT_GALLERY_MAX_IMAGES}`)}
            </DialogDescription>
          </DialogHeader>
          <PickerLibrary
            onlyImages
            onSelect={toggle}
            selectedIds={chosen.map((image) => image.mediaId)}
          />
          {isTooMany ? (
            <FormAlert tone="warning">{copy.tooMany(RICHTEXT_GALLERY_MAX_IMAGES)}</FormAlert>
          ) : null}
          <DialogFooter className="items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <output className="m-0 text-sm font-medium tabular-nums">
                {copy.selectedCount(chosen.length)}
              </output>
              {canUpload ? (
                <Button type="button" variant="secondary" onClick={() => setIsUploading(true)}>
                  {copy.uploadMore}
                </Button>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={onClose}>
                {copy.cancel}
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={!canSave}
                onClick={() =>
                  onSave(chosen.map(({ mediaId, src, alt }) => ({ mediaId, src, alt })))
                }
              >
                {isEditing ? copy.save : copy.insert}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {isUploading ? (
        <UploadDialog
          mode="many"
          open
          accept={MEDIA_IMAGE_MIME_TYPES}
          onClose={() => setIsUploading(false)}
          onUploaded={appendUploaded}
        />
      ) : null}
    </>
  );
}
