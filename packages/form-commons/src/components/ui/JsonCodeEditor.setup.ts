import { autocompletion, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { linter, lintGutter, type LintSource } from '@codemirror/lint';
import { Annotation, Compartment, EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
  placeholder,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';

import { readCspNonce } from '@/constants/Security.constants';

export type JsonEditorOptions = {
  parent: HTMLElement;
  doc: string;
  placeholder?: string | undefined;
  readOnly: boolean;
  disabled: boolean;
  attributes: Record<string, string>;
  onChange: (text: string) => void;
  onBlur: () => void;
};

export type JsonEditorHandle = {
  getDoc: () => string;
  setDoc: (text: string) => void;
  setState: (state: { readOnly: boolean; disabled: boolean }) => void;
  setAttributes: (attributes: Record<string, string>) => void;
  focus: () => void;
  destroy: () => void;
};

const FROM_OUTSIDE = Annotation.define<boolean>();

/** Colours come from the code tokens, so the editor follows the app theme (D23). */
const editorTheme = EditorView.theme({
  '&': {
    color: 'var(--code-foreground)',
    backgroundColor: 'transparent',
    fontSize: '0.875rem',
    width: '100%',
    minWidth: '0',
    minHeight: 'inherit',
    maxHeight: 'inherit',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--font-family-mono)',
    lineHeight: '1.5',
    overflow: 'auto',
  },
  '.cm-content': { caretColor: 'var(--code-foreground)', padding: '0.5rem 0' },
  '.cm-line': { padding: '0 0.5rem' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--code-foreground)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
    { backgroundColor: 'var(--primary)', opacity: '0.45' },
  '.cm-activeLine': {
    backgroundColor: 'color-mix(in oklab, var(--code-foreground) 6%, transparent)',
  },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'var(--code-muted-foreground)',
    border: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 0.5rem 0 0.75rem',
    fontVariantNumeric: 'tabular-nums',
  },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--code-foreground)' },
  '.cm-foldPlaceholder': {
    backgroundColor: 'transparent',
    border: 'none',
    color: 'var(--code-muted-foreground)',
  },
  '.cm-placeholder': { color: 'var(--code-muted-foreground)' },
  '&.cm-focused .cm-matchingBracket': {
    backgroundColor: 'color-mix(in oklab, var(--code-foreground) 18%, transparent)',
  },
  '.cm-tooltip': {
    backgroundColor: 'var(--popover)',
    color: 'var(--popover-foreground)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-control, 0.375rem)',
  },
  '.cm-diagnostic-error': { borderLeftColor: 'var(--destructive)' },
});

const syntaxColours = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--code-syntax-key)' },
  { tag: tags.string, color: 'var(--code-syntax-string)' },
  { tag: [tags.number, tags.integer, tags.float], color: 'var(--code-syntax-number)' },
  { tag: [tags.bool, tags.null, tags.keyword], color: 'var(--code-syntax-keyword)' },
  {
    tag: [tags.punctuation, tags.separator, tags.bracket, tags.brace],
    color: 'var(--code-muted-foreground)',
  },
]);

const parseJsonDiagnostics = jsonParseLinter();

/** Blank text is "no value", so it carries no parse-error mark. */
const lintNonBlankJson: LintSource = (view) =>
  view.state.doc.toString().trim() === '' ? [] : parseJsonDiagnostics(view);

export function createJsonEditor(options: JsonEditorOptions): JsonEditorHandle {
  const nonce = readCspNonce();
  const stateCompartment = new Compartment();
  const attributesCompartment = new Compartment();

  const stateExtensions = ({ readOnly, disabled }: { readOnly: boolean; disabled: boolean }) => [
    EditorState.readOnly.of(readOnly || disabled),
    EditorView.editable.of(!disabled),
  ];
  const attributeExtensions = (attributes: Record<string, string>) =>
    EditorView.contentAttributes.of(attributes);

  const view = new EditorView({
    parent: options.parent,
    state: EditorState.create({
      doc: options.doc,
      extensions: [
        ...(nonce ? [EditorView.cspNonce.of(nonce)] : []),
        lineNumbers(),
        foldGutter(),
        lintGutter(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion({ activateOnTyping: false }),
        highlightActiveLine(),
        json(),
        linter(lintNonBlankJson),
        syntaxHighlighting(syntaxColours),
        // No indentWithTab: Tab and Shift+Tab must leave the editor.
        keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...foldKeymap]),
        editorTheme,
        placeholder(options.placeholder ?? ''),
        stateCompartment.of(stateExtensions(options)),
        attributesCompartment.of(attributeExtensions(options.attributes)),
        EditorView.updateListener.of((update) => {
          const fromOutside = update.transactions.some((tr) => tr.annotation(FROM_OUTSIDE));
          if (update.docChanged && !fromOutside) options.onChange(update.state.doc.toString());
        }),
        EditorView.domEventHandlers({
          blur: () => {
            options.onBlur();
          },
        }),
      ],
    }),
  });

  return {
    getDoc: () => view.state.doc.toString(),
    setDoc: (text) => {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        annotations: FROM_OUTSIDE.of(true),
      });
    },
    setState: (next) => {
      view.dispatch({ effects: stateCompartment.reconfigure(stateExtensions(next)) });
    },
    setAttributes: (attributes) => {
      view.dispatch({
        effects: attributesCompartment.reconfigure(attributeExtensions(attributes)),
      });
    },
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
