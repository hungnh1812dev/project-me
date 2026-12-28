import { useQueryClient } from '@tanstack/react-query';

import type { MediaFile } from '../api/Media.api';
import { MEDIA_QUERY_KEY } from '../api/Media.queries';
import { MEDIA_IMAGE_MIME_TYPES } from '../Media.constants';
import { UploadDialog } from '../upload/UploadDialog';
import { MediaPickerDialog } from './MediaPickerDialog';

/** What the editor needs to put a library image at the cursor. */
export interface InsertedImage {
  src: string;
  alt: string;
  mediaId: string;
}

export type ImageInsertSource = 'upload' | 'library';

/** Opens the one-image upload dialog or the image-only picker; the result goes to the cursor. */
export function ImageInsertDialog({
  source,
  onClose,
  onInsert,
}: {
  source: ImageInsertSource | null;
  onClose: () => void;
  onInsert: (image: InsertedImage) => void;
}) {
  const queryClient = useQueryClient();

  if (source === 'upload') {
    return (
      <UploadDialog
        mode="one"
        open
        accept={MEDIA_IMAGE_MIME_TYPES}
        onClose={onClose}
        onUploaded={([created]) => {
          void queryClient.invalidateQueries({ queryKey: MEDIA_QUERY_KEY });
          if (created !== undefined)
            onInsert({ src: created.url, alt: created.alt ?? '', mediaId: created.id });
        }}
      />
    );
  }
  if (source === 'library') {
    return (
      <MediaPickerDialog
        open
        onlyImages
        onClose={onClose}
        onSelect={(file: MediaFile) => {
          onInsert({ src: file.url, alt: file.alt ?? '', mediaId: file.id });
          onClose();
        }}
      />
    );
  }
  return null;
}
