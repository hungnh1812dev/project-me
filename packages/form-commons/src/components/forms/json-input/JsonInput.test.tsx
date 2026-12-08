import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useFormContext } from 'react-hook-form';
import { vi } from 'vitest';

import { TestForm } from '../../../../test/TestForm.fixture';
import { isValidJsonText, JsonInput } from './JsonInput';

describe('isValidJsonText', () => {
  it.each(['', '  ', '{"a":1}', '[1,2]', 'null', '"x"'])('accepts %j', (text) => {
    expect(isValidJsonText(text)).toBe(true);
  });
  it.each(['{', "{'a':1}", 'undefined', '[1,]'])('rejects %j', (text) => {
    expect(isValidJsonText(text)).toBe(false);
  });
});

describe('JsonInput', () => {
  it('reports invalid JSON and blocks submit', async () => {
    const onValid = vi.fn<(values: { j: string }) => void>();
    render(
      <TestForm<{ j: string }> options={{ defaultValues: { j: '' } }} onValid={onValid}>
        <JsonInput name="j" label="Tech stack" invalidMessage="Enter valid JSON." />
      </TestForm>,
    );
    await userEvent.type(screen.getByLabelText('Tech stack'), 'not json');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter valid JSON.')).toBeInTheDocument();
    expect(onValid).not.toHaveBeenCalled();
  });

  it('submits valid JSON text unchanged, and allows blank', async () => {
    const onValid = vi.fn<(values: { j: string }) => void>();
    render(
      <TestForm<{ j: string }> options={{ defaultValues: { j: '' } }} onValid={onValid}>
        <JsonInput name="j" label="Tech stack" invalidMessage="Enter valid JSON." />
      </TestForm>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onValid).toHaveBeenLastCalledWith({ j: '' }, expect.anything());
    await userEvent.type(screen.getByLabelText('Tech stack'), '[["a"]');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onValid).toHaveBeenLastCalledWith({ j: '["a"]' }, expect.anything());
  });

  it('merges className onto the editor frame and fieldClassName onto the field', () => {
    render(
      <TestForm<{ v: string }> options={{ defaultValues: { v: '' } }}>
        <JsonInput
          name="v"
          label="Label"
          invalidMessage="Bad"
          className="max-h-96"
          fieldClassName="col-span-2"
        />
      </TestForm>,
    );
    const frame = screen.getByLabelText('Label').closest('[data-slot="code-textarea"]');
    expect(frame).toHaveClass('max-h-96');
    expect(frame?.closest('[data-slot="field"]')).toHaveClass('col-span-2');
  });

  it('does not let rows set the height', () => {
    render(
      <TestForm<{ v: string }> options={{ defaultValues: { v: '' } }}>
        <JsonInput name="v" label="Label" invalidMessage="Bad" rows={12} />
      </TestForm>,
    );
    expect(screen.getByLabelText('Label')).not.toHaveAttribute('rows');
  });
});

const codeEditor = vi.hoisted(() => ({ content: null as HTMLElement | null }));

vi.mock('@/components/ui/JsonCodeEditor.setup', () => ({
  createJsonEditor: (options: {
    parent: HTMLElement;
    doc: string;
    attributes: Record<string, string>;
    onChange: (text: string) => void;
    onBlur: () => void;
  }) => {
    const content = document.createElement('div');
    content.setAttribute('role', 'textbox');
    Object.entries(options.attributes).forEach(([key, value]) => content.setAttribute(key, value));
    content.textContent = options.doc;
    content.addEventListener('input', () => options.onChange(content.textContent ?? ''));
    content.addEventListener('blur', () => options.onBlur());
    options.parent.append(content);
    codeEditor.content = content;
    return {
      getDoc: () => content.textContent ?? '',
      setDoc: (text: string) => {
        content.textContent = text;
      },
      setState: () => undefined,
      setAttributes: (attributes: Record<string, string>) =>
        Object.entries(attributes).forEach(([key, value]) => content.setAttribute(key, value)),
      destroy: () => content.remove(),
    };
  },
}));

function ResetButton() {
  const form = useFormContext<{ j: string }>();
  return (
    <button type="button" onClick={() => form.reset({ j: '' })}>
      Reset
    </button>
  );
}

describe('JsonInput editor="code"', () => {
  it('shows the same message on invalid text after blur and blocks submit', async () => {
    const onValid = vi.fn<(values: { j: string }) => void>();
    render(
      <TestForm<{ j: string }>
        options={{ defaultValues: { j: '' }, mode: 'onBlur' }}
        onValid={onValid}
      >
        <JsonInput name="j" label="Payload" invalidMessage="Enter valid JSON." editor="code" />
      </TestForm>,
    );
    const editor = await screen.findByRole('textbox', { name: 'Payload' });
    editor.textContent = 'not json';
    editor.dispatchEvent(new Event('input'));
    editor.dispatchEvent(new Event('blur'));
    expect(await screen.findByText('Enter valid JSON.')).toBeInTheDocument();
    expect(editor).toHaveAttribute('aria-invalid', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onValid).not.toHaveBeenCalled();
  });

  it('submits the raw text and shows the form value again after a reset', async () => {
    const onValid = vi.fn<(values: { j: string }) => void>();
    render(
      <TestForm<{ j: string }> options={{ defaultValues: { j: '' } }} onValid={onValid}>
        <JsonInput name="j" label="Payload" invalidMessage="Bad" editor="code" />
        <ResetButton />
      </TestForm>,
    );
    const editor = await screen.findByRole('textbox', { name: 'Payload' });
    editor.textContent = '{"a":  1}';
    editor.dispatchEvent(new Event('input'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onValid).toHaveBeenLastCalledWith({ j: '{"a":  1}' }, expect.anything());
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(editor).toHaveTextContent(''));
  });

  it('merges className onto the editor frame and fieldClassName onto the field', () => {
    const { container } = render(
      <TestForm<{ j: string }> options={{ defaultValues: { j: '' } }}>
        <JsonInput
          name="j"
          label="Payload"
          invalidMessage="Bad"
          editor="code"
          className="h-40"
          fieldClassName="col-span-2"
        />
      </TestForm>,
    );
    const frame = container.querySelector('[data-slot="json-code-editor"]');
    expect(frame).toHaveClass('h-40');
    expect(frame?.closest('[data-slot="field"]')).toHaveClass('col-span-2');
  });
});
