'use client';

import { createContext, createElement, lazy, Suspense, useContext, type ReactNode } from 'react';
import type { GalleryImage } from '@abyss/ab-slider/react';
import parse, { Element, type DOMNode, type HTMLReactParserOptions } from 'html-react-parser';

import { SITE_CONTROL_TEXT } from '@/config/fallback/LastResort.constants';

import { sanitizeHtml } from './HTMLParser.rules';

const ImageOriginsContext = createContext<readonly string[]>([]);

/** What a caller may tune when HTML becomes elements; the one options type callers use (D34). */
export type HTMLParserOptions = HTMLReactParserOptions;

/** Gives every `HTMLParser` below it the image origins the server allows (the browser never reads them from env). */
export function HTMLParserProvider({
  imageOrigins,
  children,
}: {
  imageOrigins: readonly string[];
  children: ReactNode;
}) {
  return <ImageOriginsContext value={imageOrigins}>{children}</ImageOriginsContext>;
}

/** Loaded on the first page that shows a gallery, so `gsap` stays out of every other page (CRTC-17). */
const ImageGallery = lazy(() =>
  import('@abyss/ab-slider/react').then((module) => ({ default: module.ImageGallery })),
);

const GALLERY_LABELS = {
  gallery: SITE_CONTROL_TEXT.gallery,
  showImage: SITE_CONTROL_TEXT.showImage,
  previousImage: SITE_CONTROL_TEXT.previousImage,
  nextImage: SITE_CONTROL_TEXT.nextImage,
};

function isGalleryElement(node: DOMNode): node is Element {
  return node instanceof Element && node.name === 'div' && 'data-gallery' in node.attribs;
}

function galleryImagesOf(gallery: Element): GalleryImage[] {
  return gallery.children
    .filter((child): child is Element => child instanceof Element && child.name === 'img')
    .map((image) => ({ src: image.attribs.src ?? '', alt: image.attribs.alt ?? '' }));
}

/** The caller's `replace` runs first; where it returns nothing, a gallery `div` becomes `ImageGallery`. */
function withGalleries(options: HTMLParserOptions | undefined): HTMLParserOptions {
  return {
    ...options,
    replace: (node, index) => {
      const replaced = options?.replace?.(node, index);
      if (replaced !== undefined && replaced !== null && replaced !== false) return replaced;
      if (!isGalleryElement(node)) return undefined;
      const images = galleryImagesOf(node);
      const [firstImage] = images;
      if (!firstImage) return <></>;
      const singleImage = createElement('img', {
        className: 'ab-slider-gallery__single',
        src: firstImage.src,
        alt: firstImage.alt,
      });
      if (images.length === 1) return singleImage;
      return (
        <Suspense fallback={singleImage}>
          <ImageGallery images={images} labels={GALLERY_LABELS} />
        </Suspense>
      );
    },
  };
}

/** The one place HTML becomes React elements (D34): sanitized with the D13 allowlist, never raw HTML injection. */
export function HTMLParser({
  content,
  component = 'div',
  className,
  parserOptions,
}: {
  content: string | null | undefined;
  component?: keyof React.JSX.IntrinsicElements;
  className?: string;
  /** Extra html-react-parser options; they only see the sanitized result. */
  parserOptions?: HTMLParserOptions;
}) {
  const imageOrigins = useContext(ImageOriginsContext);
  if (!content) return null;
  return createElement(
    component,
    { className },
    parse(sanitizeHtml(content, imageOrigins), withGalleries(parserOptions)),
  );
}
