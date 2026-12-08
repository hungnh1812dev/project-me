interface FakeEditorOptions {
  parent: HTMLElement;
  doc: string;
  placeholder?: string | undefined;
  readOnly: boolean;
  disabled: boolean;
  attributes: Record<string, string>;
  onChange: (text: string) => void;
  onBlur: () => void;
}

/**
 * Stands in for the CodeMirror setup of `JsonCodeEditor` (jsdom has no text measuring): a plain
 * textarea inside the editor frame, with the same ids, aria attributes and change / blur reports.
 */
export function fakeJsonEditorSetup() {
  return {
    createJsonEditor(options: FakeEditorOptions) {
      const area = document.createElement('textarea');
      const applyAttributes = (attributes: Record<string, string>) =>
        Object.entries(attributes).forEach(([name, value]) => area.setAttribute(name, value));
      applyAttributes(options.attributes);
      area.value = options.doc;
      area.placeholder = options.placeholder ?? '';
      area.readOnly = options.readOnly;
      area.disabled = options.disabled;
      area.addEventListener('input', () => options.onChange(area.value));
      area.addEventListener('blur', () => options.onBlur());
      options.parent.append(area);
      return {
        getDoc: () => area.value,
        setDoc: (text: string) => {
          area.value = text;
        },
        setState: (state: { readOnly: boolean; disabled: boolean }) => {
          area.readOnly = state.readOnly;
          area.disabled = state.disabled;
        },
        setAttributes: applyAttributes,
        focus: () => area.focus(),
        destroy: () => area.remove(),
      };
    },
  };
}
