'use client';

import { useState } from 'react';

import { hasText } from '@/lib/text/TextTemplate.rules';

import type { AboutMeMedia } from './AboutMe.rules';

const IMAGE_CLASS = 'block size-full object-cover object-top';
const PANEL_CLASS =
  'bg-muted text-foreground font-display flex size-full items-center justify-center p-4 text-center text-lg font-semibold text-balance';

/** A File Library picture with its stored alt text and its size reserved; nothing for a picture with no address (AM-8). */
export function MediaImage({
  media,
  className = IMAGE_CLASS,
  onError,
}: {
  media: AboutMeMedia | null;
  className?: string;
  onError?: () => void;
}) {
  if (media === null || !hasText(media.url)) return null;
  const handleRef = (image: HTMLImageElement | null) => {
    // A picture that failed before this script ran gets no error event.
    if (image?.complete === true && image.naturalWidth === 0) onError?.();
  };
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the File Library origin is allowed by the CSP; next/image would need a loader
    <img
      ref={handleRef}
      src={media.url}
      alt={media.alt ?? ''}
      width={media.width ?? undefined}
      height={media.height ?? undefined}
      className={className}
      onError={onError}
    />
  );
}

/**
 * The cover of a project in a frame whose shape the parent sets (AM-8). A project with no cover, or one that
 * fails to load, shows its name on a plain panel; no drawn pattern stands in for the product.
 */
export function ProjectCover({
  cover,
  name,
  className,
}: {
  cover: AboutMeMedia | null;
  name: string | null;
  className?: string;
}) {
  const [hasFailed, setHasFailed] = useState(false);
  const isPicture = !hasFailed && cover !== null && hasText(cover.url);
  return (
    <div className={className}>
      {isPicture ? (
        <MediaImage media={cover} onError={() => setHasFailed(true)} />
      ) : (
        <div className={PANEL_CLASS}>{name}</div>
      )}
    </div>
  );
}
