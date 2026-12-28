import type { Editor } from '@tiptap/react';
import { Images, Link, Link2Off, Minus, Redo2, Undo2, type LucideIcon } from 'lucide-react';

import type { RichtextExternalImageDialogLabels } from './dialogs/RichtextExternalImageDialog';
import type { RichtextLinkDialogLabels } from './dialogs/RichtextLinkDialog';
import type { RichtextTool } from './Richtext.setup';
import type { RichtextGalleryLabels } from './RichtextGallery';
import {
  buildColorControl,
  type RichtextColorLabels,
  type RichtextToolbarColors,
} from './RichtextTextColor';
import {
  BLOCKS,
  buildAlignmentButtons,
  buildBlockTypeMenu,
  buildImageMenu,
  MARKS,
  plainButton,
  toggleButton,
} from './RichtextToolbarControls';

const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const;
type HeadingLabelKey = `heading${(typeof HEADING_LEVELS)[number]}`;

/** Names the "Insert media" menu and its items. */
export interface RichtextInsertMediaLabels {
  label: string;
  upload: string;
  library: string;
  external: string;
}

export type RichtextLabels = {
  toolbar: string;
  undo: string;
  redo: string;
  /** Names the block type menu; its button also shows the current block type. */
  blockType: string;
  paragraph: string;
  bold: string;
  italic: string;
  underline: string;
  strike: string;
  code: string;
  alignLeft: string;
  alignCenter: string;
  alignRight: string;
  alignJustify: string;
  bulletList: string;
  orderedList: string;
  blockquote: string;
  codeBlock: string;
  horizontalRule: string;
  link: string;
  unlink: string;
  linkDialog: RichtextLinkDialogLabels;
  externalImageDialog: RichtextExternalImageDialogLabels;
  insertMedia: RichtextInsertMediaLabels;
  gallery: RichtextGalleryLabels;
} & RichtextColorLabels &
  Record<HeadingLabelKey, string>;

export interface RichtextToolbarButton {
  kind: 'button';
  key: string;
  label: string;
  icon: LucideIcon;
  isActive: boolean;
  isDisabled: boolean;
  run: () => void;
}

export interface RichtextToolbarMenuItem {
  key: string;
  label: string;
  isActive: boolean;
  run: () => void;
}

export interface RichtextToolbarMenu {
  kind: 'menu';
  key: string;
  label: string;
  currentLabel: string;
  /** Set: the menu button shows this icon (named by `label`) instead of `currentLabel`. */
  icon?: LucideIcon;
  items: RichtextToolbarMenuItem[];
}

export type RichtextToolbarControl =
  RichtextToolbarButton | RichtextToolbarMenu | RichtextToolbarColors;

/** An image at the cursor: a File Library one has a `mediaId`, an external one (RT-4) has none. */
export interface RichtextImage {
  src: string;
  alt: string;
  mediaId?: string;
}

/** A host source of images: it receives `insert` and calls it with the chosen image. */
export type RequestImage = (insert: (image: RichtextImage) => void) => void;

/** The "Insert media" menu shows an item for each source the host gives; "External image link" is always there. */
export interface RichtextImageSources {
  upload?: RequestImage | undefined;
  library?: RequestImage | undefined;
}

export interface RichtextToolbarOptions {
  imageSources?: RichtextImageSources | undefined;
  /** Called by the link button, which has no dialog of its own; the host opens it. */
  onRequestLink?: (() => void) | undefined;
  /** Opens the external image dialog; the "Insert media" menu item calls it. */
  onRequestExternalImage?: (() => void) | undefined;
  /** Opens the host's gallery dialog; the "Image gallery" button shows only with it. */
  onRequestGallery?: (() => void) | undefined;
  /** Shows only these tools; unset shows all. */
  tools?: readonly RichtextTool[] | undefined;
}

export interface RichtextToolbarGroup {
  key: string;
  controls: RichtextToolbarControl[];
}

type ToolEntry = readonly [
  tool: RichtextTool,
  group: string,
  build: () => RichtextToolbarControl[],
];

/**
 * One entry per tool, in toolbar order; a new control is one more entry. A control is built
 * only when its tool is shown, because a tool left out has no editor command to query.
 */
export function buildRichtextToolbar(
  editor: Editor,
  labels: RichtextLabels,
  options: RichtextToolbarOptions = {},
): RichtextToolbarGroup[] {
  const { onRequestLink, onRequestGallery, tools } = options;
  const entries: ToolEntry[] = [
    [
      'undo',
      'history',
      () => [
        plainButton('undo', labels.undo, Undo2, !editor.can().undo(), () =>
          editor.chain().focus().undo().run(),
        ),
      ],
    ],
    [
      'redo',
      'history',
      () => [
        plainButton('redo', labels.redo, Redo2, !editor.can().redo(), () =>
          editor.chain().focus().redo().run(),
        ),
      ],
    ],
    ['blockType', 'blockType', () => [buildBlockTypeMenu(editor, labels)]],
    ...MARKS.map((mark): ToolEntry => [
      mark.key,
      'marks',
      () => [toggleButton(editor, labels, mark)],
    ]),
    ['color', 'color', () => [buildColorControl(editor, labels)]],
    ['alignment', 'alignment', () => buildAlignmentButtons(editor, labels)],
    ...BLOCKS.map((block): ToolEntry => [
      block.key,
      'blocks',
      () => [toggleButton(editor, labels, block)],
    ]),
    [
      'horizontalRule',
      'blocks',
      () => [
        plainButton('horizontalRule', labels.horizontalRule, Minus, false, () =>
          editor.chain().focus().setHorizontalRule().run(),
        ),
      ],
    ],
    [
      'link',
      'link',
      () => [
        {
          kind: 'button',
          key: 'link',
          label: labels.link,
          icon: Link,
          isActive: editor.isActive('link'),
          isDisabled: false,
          run: () => onRequestLink?.(),
        },
        plainButton('unlink', labels.unlink, Link2Off, !editor.isActive('link'), () =>
          editor.chain().focus().extendMarkRange('link').unsetLink().run(),
        ),
      ],
    ],
    ['image', 'image', () => [buildImageMenu(editor, labels, options)]],
    [
      'gallery',
      'image',
      () =>
        onRequestGallery
          ? [plainButton('gallery', labels.gallery.button, Images, false, onRequestGallery)]
          : [],
    ],
  ];
  const groups: RichtextToolbarGroup[] = [];
  for (const [tool, groupKey, build] of entries) {
    if (tools && !tools.includes(tool)) continue;
    const controls = build();
    if (controls.length === 0) continue;
    const group = groups.find((candidate) => candidate.key === groupKey);
    if (group) group.controls.push(...controls);
    else groups.push({ key: groupKey, controls });
  }
  return groups;
}
