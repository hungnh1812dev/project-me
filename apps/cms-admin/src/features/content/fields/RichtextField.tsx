import { lazy, Suspense, useState, type ComponentProps } from 'react';
import type { RichtextImage, RichtextLabels } from '@abyss/form-commons/richtext-input';
import { API_ENDPOINTS } from '@config/Api.endpoints';
import { appEnv } from '@config/App.env';
import type { RegisterOptions } from 'react-hook-form';

import { useCallerAccess } from '../../access';
import { ImageGalleryDialog, ImageInsertDialog, MEDIA_SUBJECT } from '../../media';

// Tiptap is the heaviest dependency; load it only when a richtext field renders.
const RichtextInput = lazy(() =>
  import('@abyss/form-commons/richtext-input').then((module) => ({
    default: module.RichtextInput,
  })),
);

// The slider and gsap load with the first gallery, not with the field.
const ImageGallery = lazy(() =>
  import('@abyss/ab-slider/react').then((module) => ({ default: module.ImageGallery })),
);

/** The path cms-api gives every image of a reviewer, on the API's own prefix. */
const REVIEWER_PLACEHOLDER_IMAGE_SRC = `${new URL(appEnv.apiBaseUrl, window.location.origin).pathname}${API_ENDPOINTS.MEDIA.PLACEHOLDER_IMAGE}`;

type GalleryViewLabels = NonNullable<ComponentProps<typeof ImageGallery>['labels']>;

interface RichtextFieldProps {
  name: string;
  label: string;
  rules?: RegisterOptions;
  labels: RichtextLabels;
  galleryLabels: GalleryViewLabels;
  loadingLabel: string;
}

type ImageInsertSource = NonNullable<ComponentProps<typeof ImageInsertDialog>['source']>;
type InsertImage = (image: RichtextImage) => void;
type SaveGallery = (images: readonly RichtextImage[]) => void;

export function RichtextField({
  name,
  label,
  rules,
  labels,
  galleryLabels,
  loadingLabel,
}: RichtextFieldProps) {
  const caller = useCallerAccess();
  // A function in state must be wrapped, or React would call it as an updater.
  const [request, setRequest] = useState<{
    source: ImageInsertSource;
    insert: InsertImage;
  } | null>(null);
  const [galleryRequest, setGalleryRequest] = useState<{
    current: readonly RichtextImage[];
    save: SaveGallery;
  } | null>(null);

  const canRead = caller.isReady && caller.can(MEDIA_SUBJECT, 'read');
  const canCreate = caller.isReady && caller.can(MEDIA_SUBJECT, 'create');

  return (
    <>
      <Suspense
        fallback={
          <div
            aria-busy="true"
            aria-live="polite"
            className="max-h-60 min-h-32 animate-pulse rounded-control bg-muted"
          >
            <span className="sr-only">{loadingLabel}</span>
          </div>
        }
      >
        <RichtextInput
          name={name}
          {...(rules ? { rules } : {})}
          disabled={caller.isReadOnly}
          placeholderImageSrc={caller.isReadOnly ? REVIEWER_PLACEHOLDER_IMAGE_SRC : undefined}
          label={label}
          labels={labels}
          imageSources={{
            upload: canCreate ? (insert) => setRequest({ source: 'upload', insert }) : undefined,
            library: canRead ? (insert) => setRequest({ source: 'library', insert }) : undefined,
          }}
          gallerySource={
            canRead ? (current, save) => setGalleryRequest({ current, save }) : undefined
          }
          renderGallery={(images) => (
            <Suspense fallback={null}>
              <ImageGallery images={images} labels={galleryLabels} />
            </Suspense>
          )}
        />
      </Suspense>
      <ImageInsertDialog
        source={request?.source ?? null}
        onClose={() => setRequest(null)}
        onInsert={(image) => request?.insert(image)}
      />
      {galleryRequest && (
        <ImageGalleryDialog
          initialImages={galleryRequest.current}
          canUpload={canCreate}
          onSave={(images) => {
            galleryRequest.save(images);
            setGalleryRequest(null);
          }}
          onClose={() => setGalleryRequest(null)}
        />
      )}
    </>
  );
}
