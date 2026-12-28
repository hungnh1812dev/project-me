import * as React from 'react';
import {
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type Editor,
  type NodeViewProps,
} from '@tiptap/react';
import { Pencil, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { RICHTEXT_GALLERY_MAX_IMAGES } from '@/constants/Richtext.constants';

import type { RichtextImage } from './RichtextToolbar';

export const GALLERY_NODE_NAME = 'gallery';
export const GALLERY_GROUP = 'gallery';

/** Names the gallery button, the block and its two actions. */
export interface RichtextGalleryLabels {
  /** The toolbar button that adds a gallery. */
  button: string;
  /** Names the gallery block (a group of images). */
  block: string;
  edit: string;
  remove: string;
}

/** Opens the host's gallery dialog with the images now in the gallery (none for a new one); `save` gets the chosen images in order. */
export type GallerySource = (
  current: readonly RichtextImage[],
  save: (images: readonly RichtextImage[]) => void,
) => void;

export type RenderGallery = (images: readonly RichtextImage[]) => React.ReactNode;

/** What the node view reads, at render time, from the host that owns the editor. */
export interface RichtextGalleryHost {
  labels?: RichtextGalleryLabels | undefined;
  gallerySource?: GallerySource | undefined;
  renderGallery?: RenderGallery | undefined;
}

/** A stable getter of the latest host props, so the editor is not rebuilt when they change. */
export function useGalleryHost(host: RichtextGalleryHost): () => RichtextGalleryHost {
  const hostRef = React.useRef(host);
  React.useLayoutEffect(() => {
    hostRef.current = host;
  });
  return React.useCallback(() => hostRef.current, []);
}

function libraryImagesOf(element: HTMLElement): RichtextImage[] {
  return Array.from(element.querySelectorAll('img[data-media-id]'))
    .slice(0, RICHTEXT_GALLERY_MAX_IMAGES)
    .map((image) => ({
      src: image.getAttribute('src') ?? '',
      alt: image.getAttribute('alt') ?? '',
      mediaId: image.getAttribute('data-media-id') ?? '',
    }));
}

function toNodeImages(images: readonly RichtextImage[]) {
  return images.map(({ src, alt, mediaId }) => ({ src, alt, mediaId }));
}

/** Inserts a gallery after the top-level block holding the selection (never inside a list, quote or paragraph). */
export function insertGallery(editor: Editor, images: readonly RichtextImage[]) {
  const { selection } = editor.state;
  const position = selection.$from.depth === 0 ? selection.to : selection.$from.after(1);
  editor
    .chain()
    .focus()
    .insertContentAt(position, { type: GALLERY_NODE_NAME, attrs: { images: toNodeImages(images) } })
    .run();
}

function replaceGallery(
  editor: Editor,
  position: number | undefined,
  images: readonly RichtextImage[],
) {
  if (position === undefined) return;
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.setNodeMarkup(position, undefined, { images: toNodeImages(images) });
      return true;
    })
    .run();
}

function ThumbnailRow({
  images,
  label,
}: {
  images: readonly RichtextImage[];
  label?: string | undefined;
}) {
  return (
    <fieldset aria-label={label} className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
      {images.map((image, index) => (
        <img
          key={`${image.mediaId ?? image.src}-${index}`}
          src={image.src}
          alt={image.alt}
          className="rounded-control border-border size-16 border object-cover"
        />
      ))}
    </fieldset>
  );
}

function GalleryNodeView({ node, selected, editor, getPos, deleteNode, extension }: NodeViewProps) {
  const host = (extension.options as { getHost: () => RichtextGalleryHost }).getHost();
  const images = node.attrs.images as RichtextImage[];
  const labels = host.labels;
  const { gallerySource } = host;
  const showActions = selected && editor.isEditable && labels !== undefined;
  return (
    <NodeViewWrapper
      data-slot="richtext-gallery"
      data-selected={selected ? '' : undefined}
      className="rounded-control border-border data-selected:ring-focus-ring my-2 border p-2 data-selected:ring-(length:--focus-ring-width)"
    >
      <div contentEditable={false}>
        {host.renderGallery ? (
          host.renderGallery(images)
        ) : (
          <ThumbnailRow images={images} label={labels?.block} />
        )}
      </div>
      {showActions && (
        <div contentEditable={false} className="mt-2 flex gap-2">
          {gallerySource && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                gallerySource(images, (next) => replaceGallery(editor, getPos(), next))
              }
            >
              <Pencil aria-hidden />
              {labels.edit}
            </Button>
          )}
          <Button type="button" variant="destructive" size="sm" onClick={() => deleteNode()}>
            <Trash2 aria-hidden />
            {labels.remove}
          </Button>
        </div>
      )}
    </NodeViewWrapper>
  );
}

/**
 * An image gallery (RT-5, RT-6): one atom block holding 1 to 20 library images, stored as
 * `<div data-gallery=""><img src alt data-media-id>...</div>`. Parsing keeps only library images,
 * so an external image inside a gallery is dropped.
 */
export const RichtextGallery = Node.create<{ getHost: () => RichtextGalleryHost }>({
  name: GALLERY_NODE_NAME,
  group: GALLERY_GROUP,
  atom: true,
  selectable: true,
  draggable: false,
  addOptions: () => ({ getHost: () => ({}) }),
  addAttributes() {
    return {
      images: {
        default: [],
        parseHTML: (element: HTMLElement) => libraryImagesOf(element),
        renderHTML: () => ({}),
      },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'div[data-gallery]',
        getAttrs: (element: HTMLElement) => (libraryImagesOf(element).length > 0 ? {} : false),
      },
    ];
  },
  renderHTML({ node }) {
    const images = node.attrs.images as RichtextImage[];
    return [
      'div',
      { 'data-gallery': '' },
      ...images.map(({ src, alt, mediaId }) => [
        'img',
        { src, alt, ...(mediaId ? { 'data-media-id': mediaId } : {}) },
      ]),
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(GalleryNodeView);
  },
});

/** The document that lets `gallery` sit only at the top level (a list item or quote takes `block` only). */
export const GalleryDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: `(block | ${GALLERY_GROUP})+`,
});
