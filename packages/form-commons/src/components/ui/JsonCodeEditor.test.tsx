import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { JsonCodeEditor } from './JsonCodeEditor';

const created = vi.hoisted(() => ({ options: [] as Array<Record<string, unknown>> }));

type FakeHandle = {
  getDoc: () => string;
  setDoc: (text: string) => void;
  setState: () => void;
  setAttributes: () => void;
  focus: () => void;
  destroy: () => void;
};

vi.mock('./JsonCodeEditor.setup', () => {
  return {
    createJsonEditor: (options: {
      parent: HTMLElement;
      doc: string;
      attributes: Record<string, string>;
      readOnly: boolean;
      disabled: boolean;
      onChange: (text: string) => void;
      onBlur: () => void;
    }): FakeHandle => {
      created.options.push(options);
      const content = document.createElement('div');
      content.setAttribute('role', 'textbox');
      content.setAttribute('contenteditable', String(!options.disabled));
      content.setAttribute('data-readonly', String(options.readOnly));
      Object.entries(options.attributes).forEach(([name, value]) =>
        content.setAttribute(name, value),
      );
      content.textContent = options.doc;
      content.addEventListener('input', () => options.onChange(content.textContent ?? ''));
      content.addEventListener('blur', () => options.onBlur());
      options.parent.append(content);
      return {
        getDoc: () => content.textContent ?? '',
        setDoc: (text) => {
          content.textContent = text;
        },
        setState: vi.fn<() => void>(),
        setAttributes: vi.fn<() => void>(),
        focus: () => content.focus(),
        destroy: vi.fn<() => void>(() => content.remove()),
      };
    },
  };
});

describe('JsonCodeEditor', () => {
  beforeEach(() => {
    created.options.length = 0;
  });

  it('renders the frame at once and mounts the editor after the setup loads', async () => {
    const { container } = render(<JsonCodeEditor value={'{"a":1}'} aria-label="Payload" />);
    const frame = container.querySelector('[data-slot="json-code-editor"]');
    expect(frame).toHaveClass('min-h-(--json-input-min-height)');
    expect(await screen.findByRole('textbox', { name: 'Payload' })).toHaveTextContent('{"a":1}');
    expect(created.options).toHaveLength(1);
  });

  it('reports the raw text on change and calls onBlur', async () => {
    const onChange = vi.fn<(text: string) => void>();
    const onBlur = vi.fn<() => void>();
    render(<JsonCodeEditor value="" onChange={onChange} onBlur={onBlur} aria-label="Payload" />);
    const editor = await screen.findByRole('textbox');
    editor.textContent = '[1, 2';
    editor.dispatchEvent(new Event('input'));
    expect(onChange).toHaveBeenCalledWith('[1, 2');
    editor.dispatchEvent(new Event('blur'));
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('replaces the text when the value changes from outside, without reformatting', async () => {
    const { rerender } = render(<JsonCodeEditor value="{}" aria-label="Payload" />);
    await screen.findByRole('textbox');
    rerender(<JsonCodeEditor value={'{"b":   2}'} aria-label="Payload" />);
    await waitFor(() => expect(screen.getByRole('textbox').textContent).toBe('{"b":   2}'));
    expect(created.options).toHaveLength(1);
  });

  it('puts the id and aria attributes on the editor content element', async () => {
    render(
      <>
        <label htmlFor="payload">Payload</label>
        <JsonCodeEditor
          id="payload"
          value=""
          aria-invalid
          aria-describedby="payload-error"
          aria-labelledby="payload-label"
        />
      </>,
    );
    const editor = await screen.findByRole('textbox');
    expect(editor).toHaveAttribute('id', 'payload');
    expect(editor).toHaveAttribute('aria-invalid', 'true');
    expect(editor).toHaveAttribute('aria-describedby', 'payload-error');
    expect(editor).toHaveAttribute('aria-labelledby', 'payload-label');
  });

  it('passes the disabled and read-only states to the editor', async () => {
    const { container, unmount } = render(<JsonCodeEditor value="" disabled readOnly />);
    const editor = await screen.findByRole('textbox');
    expect(editor).toHaveAttribute('contenteditable', 'false');
    expect(editor).toHaveAttribute('data-readonly', 'true');
    expect(container.querySelector('[data-slot="json-code-editor"]')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    unmount();
  });

  it('merges className onto the frame and destroys the editor on unmount', async () => {
    const { container, unmount } = render(<JsonCodeEditor value="" className="max-h-40" />);
    expect(container.querySelector('[data-slot="json-code-editor"]')).toHaveClass('max-h-40');
    await screen.findByRole('textbox');
    unmount();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('focuses the editor when its label is clicked', async () => {
    render(
      <>
        <label htmlFor="payload-editor">Documents</label>
        <JsonCodeEditor value="" id="payload-editor" />
      </>,
    );
    const editor = await screen.findByRole('textbox');
    await userEvent.click(screen.getByText('Documents'));
    expect(editor).toHaveFocus();
  });

  it('focuses the editor once mounted when autoFocus is set', async () => {
    render(
      <JsonCodeEditor
        value=""
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- this test covers the opt-in prop
        autoFocus
        aria-label="Payload"
      />,
    );
    expect(await screen.findByRole('textbox')).toHaveFocus();
  });

  it('does not grab Tab while typing', async () => {
    render(
      <>
        <JsonCodeEditor value="" aria-label="Payload" />
        <button type="button">Next</button>
      </>,
    );
    const editor = await screen.findByRole('textbox');
    editor.focus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
  });
});
