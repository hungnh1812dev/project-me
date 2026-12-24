import * as React from 'react';
import type { Editor } from '@tiptap/react';

import { normalizeRichtextHtml, withoutAddedBlank } from './Richtext.setup';

/**
 * Keeps the form value equal to the stored HTML until the content really changes. The editor
 * writes the same content in another form (`<br>` for a stored `<br />`, a paragraph added after
 * a last list), which alone would mark an untouched form as edited.
 */
export function useStoredHtml(initialValue: string) {
  /** The stored value and what the editor makes of it. */
  const loaded = React.useRef({ stored: initialValue, html: '' });
  /** The value the editor shows, so an outside change (reset, loaded document) is told apart. */
  const shown = React.useRef(initialValue);

  const rememberLoaded = React.useCallback((editor: Editor) => {
    loaded.current = { stored: shown.current, html: withoutAddedBlank(editor.getHTML()) };
  }, []);

  const valueOf = React.useCallback((editor: Editor): string => {
    const html = editor.getHTML();
    const isStoredContent = withoutAddedBlank(html) === loaded.current.html;
    shown.current = isStoredContent ? loaded.current.stored : normalizeRichtextHtml(html);
    return shown.current;
  }, []);

  const showOutsideValue = React.useCallback(
    (editor: Editor, value: string) => {
      if (value === shown.current) return;
      editor.commands.setContent(value, { emitUpdate: false });
      shown.current = value;
      rememberLoaded(editor);
    },
    [rememberLoaded],
  );

  return { rememberLoaded, valueOf, showOutsideValue };
}
