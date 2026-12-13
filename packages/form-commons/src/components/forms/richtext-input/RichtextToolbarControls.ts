import type { Editor } from '@tiptap/react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Code2,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Quote,
  Strikethrough,
  Underline,
  type LucideIcon,
} from 'lucide-react';

import type {
  RichtextImage,
  RichtextLabels,
  RichtextToolbarButton,
  RichtextToolbarMenu,
  RichtextToolbarMenuItem,
  RichtextToolbarOptions,
} from './RichtextToolbar';

const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const;

type Chain = ReturnType<Editor['chain']>;
type ChainCommand = (chain: ReturnType<Chain['focus']>) => ReturnType<Chain['focus']>;

export const ALIGNMENTS = [
  { value: 'left', labelKey: 'alignLeft', icon: AlignLeft },
  { value: 'center', labelKey: 'alignCenter', icon: AlignCenter },
  { value: 'right', labelKey: 'alignRight', icon: AlignRight },
  { value: 'justify', labelKey: 'alignJustify', icon: AlignJustify },
] as const;

interface MarkDefinition {
  key: 'bold' | 'italic' | 'underline' | 'strike' | 'code';
  icon: LucideIcon;
  toggle: ChainCommand;
}

export const MARKS: readonly MarkDefinition[] = [
  { key: 'bold', icon: Bold, toggle: (chain) => chain.toggleBold() },
  { key: 'italic', icon: Italic, toggle: (chain) => chain.toggleItalic() },
  { key: 'underline', icon: Underline, toggle: (chain) => chain.toggleUnderline() },
  { key: 'strike', icon: Strikethrough, toggle: (chain) => chain.toggleStrike() },
  { key: 'code', icon: Code, toggle: (chain) => chain.toggleCode() },
];

interface BlockDefinition {
  key: 'bulletList' | 'orderedList' | 'blockquote' | 'codeBlock';
  icon: LucideIcon;
  toggle: ChainCommand;
}

export const BLOCKS: readonly BlockDefinition[] = [
  { key: 'bulletList', icon: List, toggle: (chain) => chain.toggleBulletList() },
  { key: 'orderedList', icon: ListOrdered, toggle: (chain) => chain.toggleOrderedList() },
  { key: 'blockquote', icon: Quote, toggle: (chain) => chain.toggleBlockquote() },
  { key: 'codeBlock', icon: Code2, toggle: (chain) => chain.toggleCodeBlock() },
];

export function toggleButton(
  editor: Editor,
  labels: RichtextLabels,
  { key, icon, toggle }: MarkDefinition | BlockDefinition,
): RichtextToolbarButton {
  return {
    kind: 'button',
    key,
    label: labels[key],
    icon,
    isActive: editor.isActive(key),
    isDisabled: false,
    run: () => void toggle(editor.chain().focus()).run(),
  };
}

export function promptForLink(editor: Editor, labels: RichtextLabels): void {
  const href = window.prompt(labels.linkPrompt);
  if (href === null) return;
  const linkChain = editor.chain().focus().extendMarkRange('link');
  if (href.trim() === '') {
    void linkChain.unsetLink().run();
    return;
  }
  void linkChain.setLink({ href: href.trim() }).run();
}

export function buildBlockTypeMenu(editor: Editor, labels: RichtextLabels): RichtextToolbarMenu {
  const paragraph: RichtextToolbarMenuItem = {
    key: 'paragraph',
    label: labels.paragraph,
    isActive: editor.isActive('paragraph'),
    run: () => void editor.chain().focus().setParagraph().run(),
  };
  const headings = HEADING_LEVELS.map((level): RichtextToolbarMenuItem => ({
    key: `heading${level}`,
    label: labels[`heading${level}`],
    isActive: editor.isActive('heading', { level }),
    run: () => void editor.chain().focus().setHeading({ level }).run(),
  }));
  const items = [paragraph, ...headings];
  return {
    kind: 'menu',
    key: 'blockType',
    label: labels.blockType,
    currentLabel: (items.find((item) => item.isActive) ?? paragraph).label,
    items,
  };
}

export function buildAlignmentButtons(
  editor: Editor,
  labels: RichtextLabels,
): RichtextToolbarButton[] {
  const canAlign = editor.isActive('paragraph') || editor.isActive('heading');
  return ALIGNMENTS.map(({ value, labelKey, icon }) => ({
    kind: 'button',
    key: labelKey,
    label: labels[labelKey],
    icon,
    isActive: editor.isActive({ textAlign: value }),
    isDisabled: !canAlign,
    run: () => void editor.chain().focus().setTextAlign(value).run(),
  }));
}

export function buildImageButton(
  editor: Editor,
  labels: RichtextLabels,
  onRequestImage: NonNullable<RichtextToolbarOptions['onRequestImage']>,
): RichtextToolbarButton {
  const insert = ({ src, alt, mediaId }: RichtextImage) =>
    void editor
      .chain()
      .focus()
      .insertContent({ type: 'image', attrs: { src, alt, mediaId } })
      .run();
  return {
    kind: 'button',
    key: 'image',
    label: labels.insertImage,
    icon: ImagePlus,
    isActive: false,
    isDisabled: false,
    run: () => onRequestImage(insert),
  };
}

export function plainButton(
  key: string,
  label: string,
  icon: LucideIcon,
  isDisabled: boolean,
  run: () => unknown,
): RichtextToolbarButton {
  return { kind: 'button', key, label, icon, isActive: false, isDisabled, run: () => void run() };
}
