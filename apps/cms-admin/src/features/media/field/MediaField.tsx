import { useState } from 'react';
import { MediaInput } from '@abyss/form-commons';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { useScreenText } from '@config/locales';
import { useQueryClient } from '@tanstack/react-query';
import { useController } from 'react-hook-form';

import { useCallerAccess } from '../../access';
import { MEDIA_QUERY_KEY } from '../api/Media.queries';
import { allowedKindsOf, MEDIA_SUBJECT, mimeTypesOfKinds } from '../Media.constants';
import { MediaPickerDialog } from '../picker/MediaPickerDialog';
import { UploadDialog } from '../upload/UploadDialog';
import { libraryFileToInput, mediaToForm } from './MediaFieldValue.rules';

/**
 * A `media` field of the dynamic form: upload, pick from the library, or detach.
 * A reviewer sees the placeholder file with a note and no action.
 */
export function MediaField({
  name,
  label,
  allowedKinds,
}: {
  name: string;
  label: string;
  allowedKinds?: readonly string[] | undefined;
}) {
  const copy = useScreenText('media').media;
  const { field, fieldState } = useController({ name });
  const queryClient = useQueryClient();
  const caller = useCallerAccess();
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState(false);

  const isReadOnly = caller.isReadOnly;
  const canRead = !isReadOnly && caller.isReady && caller.can(MEDIA_SUBJECT, 'read');
  const canCreate = !isReadOnly && caller.isReady && caller.can(MEDIA_SUBJECT, 'create');
  const { rememberOpener, restoreFocus } = useRestoreFocus();
  const openUpload = canCreate
    ? () => {
        rememberOpener(document.activeElement);
        setUploading(true);
      }
    : undefined;

  return (
    <>
      <MediaInput
        label={label}
        labels={{
          ...copy.input,
          previewFallback: copy.previewFallback,
          videoBadge: copy.videoBadge,
          audioBadge: copy.audioBadge,
          pdfBadge: copy.pdfBadge,
        }}
        value={mediaToForm(field.value)}
        error={fieldState.error?.message}
        disabled={isReadOnly}
        description={isReadOnly ? copy.previewHiddenForReviewers : undefined}
        onOpenLibrary={canRead ? () => setPicking(true) : undefined}
        onUpload={openUpload}
        onReplace={openUpload}
        onRemove={isReadOnly ? undefined : () => field.onChange(null)}
      />
      {canCreate ? (
        <UploadDialog
          mode="one"
          open={uploading}
          {...(allowedKinds === undefined
            ? {}
            : { accept: mimeTypesOfKinds(allowedKindsOf(allowedKinds)), isKindLimited: true })}
          onClose={() => setUploading(false)}
          onCloseAutoFocus={restoreFocus}
          onUploaded={([created]) => {
            void queryClient.invalidateQueries({ queryKey: MEDIA_QUERY_KEY });
            if (created !== undefined) field.onChange(libraryFileToInput(created));
          }}
        />
      ) : null}
      {canRead ? (
        <MediaPickerDialog
          open={picking}
          selectedId={mediaToForm(field.value)?.id}
          onClose={() => setPicking(false)}
          allowedKinds={allowedKinds === undefined ? undefined : allowedKindsOf(allowedKinds)}
          onSelect={(file) => {
            field.onChange(libraryFileToInput(file));
            setPicking(false);
          }}
        />
      ) : null}
    </>
  );
}
