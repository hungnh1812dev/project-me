import * as React from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { cn } from 'cn';

import { readCspNonce } from '@/constants/Security.constants';

import { buildRichtextExtensions, type RichtextTool } from './Richtext.setup';
import { RICHTEXT_CONTENT_CLASS } from './Richtext.styles';
import { useGalleryHost, type RenderGallery } from './RichtextGallery';

export interface RichtextViewProps {
  /** Sanitised HTML. It is parsed into the editor schema, so anything outside the allowlist is dropped; never set as raw HTML. */
  html: string;
  /** Accessible name of the text. */
  label: string;
  /** Narrows the schema like `RichtextInput`; unset keeps all tools. Read once. */
  tools?: readonly RichtextTool[] | undefined;
  /** Shows a gallery block (RT-8); without it a gallery is a row of thumbnails. Read when the block renders. */
  renderGallery?: RenderGallery | undefined;
  className?: string | undefined;
}

/** Read-only rich text: the editor in non-editable mode, with no toolbar and no form. */
function RichtextView({ html, label, tools, renderGallery, className }: RichtextViewProps) {
  const getGalleryHost = useGalleryHost({ renderGallery });
  const editor = useEditor({
    extensions: React.useMemo(
      () => buildRichtextExtensions(tools, getGalleryHost),
      [tools, getGalleryHost],
    ),
    content: html,
    editable: false,
    immediatelyRender: false,
    injectNonce: readCspNonce(),
    editorProps: {
      attributes: { role: 'document', 'aria-label': label },
    },
  });

  React.useEffect(() => {
    editor?.commands.setContent(html, { emitUpdate: false });
  }, [editor, html]);

  return (
    <div data-slot="richtext-view" className={cn('wrap-anywhere', className)}>
      <EditorContent
        editor={editor}
        className={cn(
          RICHTEXT_CONTENT_CLASS,
          '[&_.tiptap]:min-h-0 [&_.tiptap]:px-0 [&_.tiptap]:py-0',
        )}
      />
    </div>
  );
}

export { RichtextView };
