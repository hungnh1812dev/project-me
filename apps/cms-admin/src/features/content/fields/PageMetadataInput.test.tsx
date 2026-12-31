import { EN_TEXT } from '@config/locales/en';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormProvider, useForm, type UseFormReturn } from 'react-hook-form';

import { PAGE_METADATA_KEY_PATHS } from '../Content.constants';
import { adapterFor } from './Field.registry';

const copy = EN_TEXT.content;
const text = copy.pageMetadata;
const adapter = adapterFor('metadata');
const EDITOR = { name: 'Page metadata' };

interface HarnessProps {
  stored?: unknown;
  onForm?: (form: UseFormReturn<{ metadata: unknown }>) => void;
  isReadOnly?: boolean;
}

function Harness({ stored = null, onForm, isReadOnly = false }: HarnessProps) {
  const form = useForm({ defaultValues: { metadata: adapter.toForm(stored) } });
  onForm?.(form);
  return (
    <FormProvider {...form}>
      <form>
        <fieldset disabled={isReadOnly}>
          {adapter.render({ name: 'metadata', label: 'Page metadata', copy })}
        </fieldset>
        <button type="button" onClick={() => void form.trigger()}>
          check
        </button>
      </form>
    </FormProvider>
  );
}

async function pasteIntoEditor(value: string) {
  const editor = screen.getByRole('textbox', EDITOR);
  await userEvent.clear(editor);
  await userEvent.click(editor);
  await userEvent.paste(value);
  return editor;
}

describe('PageMetadataInput', () => {
  it('shows the stored object as indented JSON under its label', () => {
    render(<Harness stored={{ title: 'Hello', alternates: { canonical: '/about' } }} />);
    const editor = screen.getByRole<HTMLTextAreaElement>('textbox', EDITOR);
    expect(JSON.parse(editor.value)).toEqual({
      title: 'Hello',
      alternates: { canonical: '/about' },
    });
    expect(editor.value).toContain('\n  "title"');
  });

  it('is empty while the field holds no value', () => {
    render(<Harness />);
    expect(screen.getByRole('textbox', EDITOR)).toHaveValue('');
  });

  it('lists the allowed keys and the spread rule under the editor', () => {
    render(<Harness />);
    const editor = screen.getByRole('textbox', EDITOR);
    const help = document.getElementById(editor.getAttribute('aria-describedby') ?? '');
    expect(help).toHaveTextContent(PAGE_METADATA_KEY_PATHS.join(', '));
    expect(help).toHaveTextContent(text.spreadHelp);
  });

  it('shows the path of a refused key on blur', async () => {
    render(<Harness />);
    const editor = await pasteIntoEditor('{"robots":"noindex"}');
    await userEvent.tab();
    expect(await screen.findByText(text.problems.unknownKey('robots'))).toBeInTheDocument();
    expect(editor).toHaveAttribute('aria-invalid', 'true');
  });

  it.each([
    ['a title over its cap', `{"title":"${'a'.repeat(71)}"}`, text.problems.tooLong('title', 70)],
    [
      'an http image',
      '{"openGraph":{"images":["http://cdn.example.com/a.png"]}}',
      text.problems.notImageAddress('openGraph.images[0]'),
    ],
    [
      'a full URL canonical',
      '{"alternates":{"canonical":"https://example.com/a"}}',
      text.problems.notSitePath('alternates.canonical'),
    ],
    ['text that is not JSON', '{bad', copy.invalidJson],
  ])('refuses %s on submit and names it', async (_case, value, message) => {
    render(<Harness />);
    await pasteIntoEditor(value);
    await userEvent.click(screen.getByRole('button', { name: 'check' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('accepts a value holding every allowed key', async () => {
    render(<Harness />);
    const editor = await pasteIntoEditor(
      '{"title":"T","keywords":["a"],"openGraph":{"images":[{"url":"/a.png","alt":"A"}]},"twitter":{"card":"summary"},"alternates":{"canonical":"/about-me"}}',
    );
    await userEvent.click(screen.getByRole('button', { name: 'check' }));
    await waitFor(() => expect(editor).not.toHaveAttribute('aria-invalid', 'true'));
  });

  it('shows the refusal of the API on the field and clears it on the next edit', async () => {
    let form: UseFormReturn<{ metadata: unknown }> | undefined;
    render(<Harness onForm={(value) => (form = value)} />);
    act(() => form?.setError('metadata', { type: 'server', message: text.refusedByServer }));
    expect(await screen.findByText(text.refusedByServer)).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', EDITOR), '{{');
    await waitFor(() => expect(screen.queryByText(text.refusedByServer)).toBeNull());
  });

  it('keeps the editor disabled for a reader who cannot update', () => {
    render(<Harness stored={{ title: 'Hello' }} isReadOnly />);
    expect(screen.getByRole('textbox', EDITOR)).toBeDisabled();
  });
});

describe('metadata adapter', () => {
  it('is editable, sends null for an emptied editor and round-trips a value', () => {
    const stored = { title: 'T', openGraph: { images: [{ url: '/a.png' }] } };
    expect(adapter.editable).toBe(true);
    expect(adapter.toApi(adapter.toForm(null))).toBeNull();
    expect(adapter.toApi('   ')).toBeNull();
    expect(adapter.toApi(adapter.toForm(stored))).toEqual(stored);
  });
});
