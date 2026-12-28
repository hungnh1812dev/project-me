import * as React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { useFormContext } from 'react-hook-form';
import { vi } from 'vitest';

import {
  normalizeRichtextHtml,
  richtextExtensions,
  RichtextInput,
  type RequestImage,
  type RichtextImageSources,
  type RichtextLabels,
  type RichtextTool,
} from '.';
import { TestForm } from '../../../../test/TestForm.fixture';
import { RichtextExternalImageDialog } from './dialogs/RichtextExternalImageDialog';
import { buildRichtextExtensions } from './Richtext.setup';

const LABELS: RichtextLabels = {
  toolbar: 'Formatting',
  undo: 'Undo',
  redo: 'Redo',
  blockType: 'Text style',
  paragraph: 'Paragraph',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  heading4: 'Heading 4',
  heading5: 'Heading 5',
  heading6: 'Heading 6',
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strike: 'Strikethrough',
  code: 'Code',
  alignLeft: 'Align left',
  alignCenter: 'Align center',
  alignRight: 'Align right',
  alignJustify: 'Justify',
  bulletList: 'Bullet list',
  orderedList: 'Numbered list',
  blockquote: 'Quote',
  codeBlock: 'Code block',
  horizontalRule: 'Divider',
  link: 'Link',
  unlink: 'Remove link',
  linkDialog: {
    title: 'Link dialog',
    address: 'Address',
    text: 'Text',
    newTab: 'Open in a new tab',
    apply: 'Apply',
    remove: 'Remove link from text',
    cancel: 'Cancel',
    savedAs: 'Will be saved as {address}',
    errorNotAccepted: 'Use https, http, mailto or tel.',
    errorTooLong: 'Too long.',
  },
  externalImageDialog: {
    title: 'External image dialog',
    address: 'Image address',
    alt: 'Alt text',
    insert: 'Insert external image',
    cancel: 'Cancel',
    errorNotAccepted: 'Use https only.',
    errorTooLong: 'Too long.',
    previewFailed: 'Preview failed.',
  },
  textColor: 'Text colour',
  clearTextColor: 'Clear colour',
  insertMedia: {
    label: 'Insert media',
    upload: 'Upload new image',
    library: 'Choose from library',
    external: 'External image link',
  },
  colors: {
    gray: 'Gray',
    red: 'Red',
    orange: 'Orange',
    amber: 'Amber',
    green: 'Green',
    teal: 'Teal',
    blue: 'Blue',
    violet: 'Violet',
    pink: 'Pink',
  },
};

/** Tags cms-api sanitizeRichtext keeps (ALLOWED_TAGS). */
const SERVER_TAGS = new Set([
  'p',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'code',
  'pre',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'a',
]);

/** jsdom cannot type into ProseMirror; Tiptap exposes the editor on its DOM node. */
const editorOf = (element: HTMLElement) => (element as HTMLElement & { editor: Editor }).editor;

describe('normalizeRichtextHtml', () => {
  it('maps the empty document to blank', () => {
    expect(normalizeRichtextHtml('<p></p>')).toBe('');
    expect(normalizeRichtextHtml('<p>x</p>')).toBe('<p>x</p>');
  });
});

function renderEditor(body = '', onValid?: (values: { body: string }) => void) {
  render(
    <TestForm<{ body: string }>
      options={{ defaultValues: { body } }}
      {...(onValid ? { onValid } : {})}
    >
      <RichtextInput name="body" label="Summary" labels={LABELS} />
    </TestForm>,
  );
  return screen.findByRole('textbox', { name: 'Summary' });
}

describe('RichtextInput toolbar', () => {
  const GROUPS_IN_ORDER = [
    ['Undo', 'Redo'],
    ['Text style: Paragraph'],
    ['Bold', 'Italic', 'Underline', 'Strikethrough', 'Code'],
    ['Text colour'],
    ['Align left', 'Align center', 'Align right', 'Justify'],
    ['Bullet list', 'Numbered list', 'Quote', 'Code block', 'Divider'],
    ['Link', 'Remove link'],
    ['Insert media'],
  ];

  it('names every control and orders them in groups split by dividers', async () => {
    await renderEditor();
    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' });
    const names = within(toolbar)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'));
    expect(names).toEqual(GROUPS_IN_ORDER.flat());
    expect(within(toolbar).getAllByRole('separator')).toHaveLength(GROUPS_IN_ORDER.length - 1);
  });

  it('shows a tooltip with the control name', async () => {
    const user = userEvent.setup();
    await renderEditor();
    await user.hover(screen.getByRole('button', { name: 'Bold' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Bold');
  });

  it('wraps on narrow widths', async () => {
    await renderEditor();
    expect(screen.getByRole('toolbar')).toHaveClass('flex-wrap');
  });

  it.each([1, 2, 3, 4, 5, 6])('sets heading %i from the block type menu', async (level) => {
    const user = userEvent.setup();
    const onValid = vi.fn<(values: { body: string }) => void>();
    const editor = await renderEditor('<p>Title</p>', onValid);
    act(() => {
      editorOf(editor).commands.focus();
    });
    await user.click(screen.getByRole('button', { name: 'Text style: Paragraph' }));
    await user.click(await screen.findByRole('menuitem', { name: `Heading ${level}` }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onValid).toHaveBeenCalled());
    expect(onValid.mock.calls[0]?.[0].body).toBe(`<h${level}>Title</h${level}><p></p>`);
    expect(
      screen.getByRole('button', { name: `Text style: Heading ${level}` }),
    ).toBeInTheDocument();
  });

  it('saves alignment as a text-align style on paragraphs and headings', async () => {
    const user = userEvent.setup();
    const onValid = vi.fn<(values: { body: string }) => void>();
    const editor = await renderEditor('<h2>Title</h2>', onValid);
    act(() => {
      editorOf(editor).commands.focus();
    });
    const centre = screen.getByRole('button', { name: 'Align center' });
    await user.click(centre);
    expect(centre).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onValid).toHaveBeenCalled());
    expect(onValid.mock.calls[0]?.[0].body).toBe(
      '<h2 style="text-align: center;">Title</h2><p></p>',
    );
  });

  it('does not offer alignment inside a code block', async () => {
    const editor = await renderEditor('<pre><code>x</code></pre>');
    act(() => {
      editorOf(editor).commands.focus();
    });
    expect(screen.getByRole('button', { name: 'Align left' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('inserts a divider and a code block', async () => {
    const user = userEvent.setup();
    const onValid = vi.fn<(values: { body: string }) => void>();
    const editor = await renderEditor('<p>a</p>', onValid);
    act(() => {
      editorOf(editor).commands.focus();
    });
    await user.click(screen.getByRole('button', { name: 'Divider' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onValid).toHaveBeenCalled());
    expect(onValid.mock.calls[0]?.[0].body).toContain('<hr>');
  });

  it('undoes the last edit', async () => {
    const user = userEvent.setup();
    const editor = await renderEditor();
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      editorOf(editor).commands.insertContent('typed');
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(editor).not.toHaveTextContent('typed');
  });

  it('is one tab stop with arrow, Home and End keys moving between controls', async () => {
    const user = userEvent.setup();
    await renderEditor();
    const toolbar = screen.getByRole('toolbar');
    await user.tab();
    const first = document.activeElement as HTMLElement;
    expect(toolbar).toContainElement(first);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).not.toBe(first);
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Insert media' }));
    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(first);
    await user.tab();
    expect(toolbar).not.toContainElement(document.activeElement as HTMLElement);
  });
});

const MEDIA_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const IMAGE_HTML = `<p><img src="https://cdn.test/a.png" alt="Logo" data-media-id="${MEDIA_ID}"></p>`;

describe('RichtextInput text colour', () => {
  it('writes the palette hex as a style and keeps it byte-identical after a reload', async () => {
    const { Editor } = await import('@tiptap/react');
    const html = '<p><span style="color: #b91c1c">red</span> plain</p>';
    const first = new Editor({ extensions: richtextExtensions, content: html });
    expect(first.getHTML()).toBe(html);
    const second = new Editor({ extensions: richtextExtensions, content: first.getHTML() });
    expect(second.getHTML()).toBe(html);
    first.destroy();
    second.destroy();
  });

  it('reads an rgb() colour of the palette back as the same hex', async () => {
    const { Editor } = await import('@tiptap/react');
    const editor = new Editor({
      extensions: richtextExtensions,
      content: '<p><span style="color: rgb(185, 28, 28)">red</span></p>',
    });
    expect(editor.getHTML()).toBe('<p><span style="color: #b91c1c">red</span></p>');
    editor.destroy();
  });

  it('does not keep a colour outside the palette', async () => {
    const { Editor } = await import('@tiptap/react');
    const editor = new Editor({
      extensions: richtextExtensions,
      content: '<p><span style="color: #123456">x</span></p>',
    });
    expect(editor.getHTML()).not.toContain('#123456');
    expect(editor.getHTML()).not.toContain('color');
    editor.destroy();
  });

  it('offers the nine named swatches with the current one marked, and applies a pick', async () => {
    const user = userEvent.setup();
    const onValid = vi.fn<(values: { body: string }) => void>();
    const editor = await renderEditor('<p>word</p>', onValid);
    act(() => {
      editorOf(editor).commands.selectAll();
    });
    await user.click(screen.getByRole('button', { name: 'Text colour' }));
    const swatches = await screen.findAllByRole('button', {
      name: /^(Gray|Red|Orange|Amber|Green|Teal|Blue|Violet|Pink)$/,
    });
    expect(swatches).toHaveLength(9);
    await user.click(screen.getByRole('button', { name: 'Red' }));
    await user.click(screen.getByRole('button', { name: 'Text colour' }));
    expect(await screen.findByRole('button', { name: 'Red' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Blue' })).toHaveAttribute('aria-pressed', 'false');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onValid).toHaveBeenCalled());
    expect(onValid.mock.calls[0]?.[0].body).toBe('<p><span style="color: #b91c1c">word</span></p>');
  });

  it('Clear removes the colour span', async () => {
    const user = userEvent.setup();
    const onValid = vi.fn<(values: { body: string }) => void>();
    const editor = await renderEditor('<p><span style="color: #b91c1c">word</span></p>', onValid);
    act(() => {
      editorOf(editor).commands.selectAll();
    });
    await user.click(screen.getByRole('button', { name: 'Text colour' }));
    await user.click(await screen.findByRole('button', { name: 'Clear colour' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onValid).toHaveBeenCalled());
    expect(onValid.mock.calls[0]?.[0].body).toBe('<p>word</p>');
  });
});

describe('RichtextInput "Insert media" menu (RT-3)', () => {
  const renderWithSources = (imageSources?: RichtextImageSources) => {
    const onValid = vi.fn<(values: { body: string }) => void>();
    render(
      <TestForm<{ body: string }> options={{ defaultValues: { body: '' } }} onValid={onValid}>
        <RichtextInput name="body" label="Summary" labels={LABELS} imageSources={imageSources} />
      </TestForm>,
    );
    return onValid;
  };
  const itemNames = () => screen.getAllByRole('menuitem').map((item) => item.textContent);

  it('lists only the external item without sources', async () => {
    const user = userEvent.setup();
    renderWithSources();
    await screen.findByRole('textbox', { name: 'Summary' });
    await user.click(screen.getByRole('button', { name: 'Insert media' }));
    expect(itemNames()).toEqual(['External image link']);
  });

  it('lists the host sources in the fixed order, external last', async () => {
    const user = userEvent.setup();
    renderWithSources({ library: vi.fn<RequestImage>(), upload: vi.fn<RequestImage>() });
    await screen.findByRole('textbox', { name: 'Summary' });
    await user.click(screen.getByRole('button', { name: 'Insert media' }));
    expect(itemNames()).toEqual(['Upload new image', 'Choose from library', 'External image link']);
  });

  it.each(['Upload new image', 'Choose from library'])(
    'runs the %s source and inserts its image with the media id at the cursor',
    async (itemName) => {
      const user = userEvent.setup();
      const source = vi.fn<RequestImage>();
      const onValid = renderWithSources(
        itemName === 'Upload new image' ? { upload: source } : { library: source },
      );
      const editor = await screen.findByRole('textbox', { name: 'Summary' });
      act(() => {
        editorOf(editor).commands.focus();
      });
      await user.click(screen.getByRole('button', { name: 'Insert media' }));
      await user.click(await screen.findByRole('menuitem', { name: itemName }));
      expect(source).toHaveBeenCalledTimes(1);
      act(() => {
        source.mock.calls[0]?.[0]({
          src: 'https://cdn.test/a.png',
          alt: 'Logo',
          mediaId: MEDIA_ID,
        });
      });
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(onValid).toHaveBeenCalled());
      expect(onValid.mock.calls[0]?.[0].body).toBe(IMAGE_HTML);
    },
  );

  it('opens the external image dialog from its item', async () => {
    const user = userEvent.setup();
    renderWithSources();
    await screen.findByRole('textbox', { name: 'Summary' });
    await user.click(screen.getByRole('button', { name: 'Insert media' }));
    await user.click(await screen.findByRole('menuitem', { name: 'External image link' }));
    expect(
      await screen.findByRole('dialog', { name: 'External image dialog' }),
    ).toBeInTheDocument();
  });

  it('opens with Enter, moves with arrows and closes with Esc back on the button', async () => {
    const user = userEvent.setup();
    renderWithSources({ library: vi.fn<RequestImage>(), upload: vi.fn<RequestImage>() });
    await screen.findByRole('textbox', { name: 'Summary' });
    const button = screen.getByRole('button', { name: 'Insert media' });
    button.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Choose from library' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  it('opens with Space', async () => {
    const user = userEvent.setup();
    renderWithSources();
    await screen.findByRole('textbox', { name: 'Summary' });
    screen.getByRole('button', { name: 'Insert media' }).focus();
    await user.keyboard(' ');
    expect(await screen.findByRole('menu')).toBeInTheDocument();
  });
});

describe('RichtextInput stored images', () => {
  it('keeps data-media-id when a stored image is loaded and saved again', async () => {
    const { Editor } = await import('@tiptap/react');
    const editor = new Editor({ extensions: richtextExtensions, content: IMAGE_HTML });
    expect(editor.getHTML()).toBe(IMAGE_HTML);
    editor.destroy();
  });
});

describe('RichtextInput', () => {
  it('shows the stored value and writes edits back as HTML', async () => {
    const onValid = vi.fn<(values: { body: string }) => void>();
    render(
      <TestForm<{ body: string }>
        options={{ defaultValues: { body: '<p>Hello</p>' } }}
        onValid={onValid}
      >
        <RichtextInput name="body" label="Summary" labels={LABELS} />
      </TestForm>,
    );
    const editor = await screen.findByRole('textbox', { name: 'Summary' });
    expect(editor).toHaveTextContent('Hello');
    act(() => {
      editorOf(editor).commands.insertContentAt(
        editorOf(editor).state.doc.content.size - 1,
        ' there',
      );
    });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onValid).toHaveBeenCalled());
    expect(onValid.mock.calls[0]?.[0].body).toContain('there');
  });

  it('stamps the page CSP nonce on the style Tiptap injects', async () => {
    const meta = document.createElement('meta');
    meta.name = 'csp-nonce';
    meta.content = 'test-nonce';
    document.head.appendChild(meta);
    document.querySelectorAll('style[data-tiptap-style]').forEach((node) => node.remove());
    render(
      <TestForm<{ body: string }> options={{ defaultValues: { body: '' } }}>
        <RichtextInput name="body" label="Summary" labels={LABELS} />
      </TestForm>,
    );
    await screen.findByRole('textbox', { name: 'Summary' });
    expect(document.querySelector('style[data-tiptap-style]')?.getAttribute('nonce')).toBe(
      'test-nonce',
    );
    meta.remove();
  });

  it('toggles bold from the toolbar', async () => {
    const onValid = vi.fn<(values: { body: string }) => void>();
    render(
      <TestForm<{ body: string }> options={{ defaultValues: { body: '' } }} onValid={onValid}>
        <RichtextInput name="body" label="Summary" labels={LABELS} />
      </TestForm>,
    );
    const editor = await screen.findByRole('textbox', { name: 'Summary' });
    act(() => {
      editorOf(editor).commands.focus();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Bold' }));
    act(() => {
      editorOf(editor).commands.insertContent('Strong');
    });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onValid).toHaveBeenCalled());
    expect(onValid.mock.calls[0]?.[0].body).toBe('<p><strong>Strong</strong></p>');
  });

  it('keeps an untouched empty value blank', async () => {
    const onValid = vi.fn<(values: { body: string }) => void>();
    render(
      <TestForm<{ body: string }> options={{ defaultValues: { body: '' } }} onValid={onValid}>
        <RichtextInput name="body" label="Summary" labels={LABELS} />
      </TestForm>,
    );
    await screen.findByRole('textbox', { name: 'Summary' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onValid).toHaveBeenCalled());
    expect(onValid.mock.calls[0]?.[0].body).toBe('');
  });

  it('shows a required error', async () => {
    render(
      <TestForm<{ body: string }> options={{ defaultValues: { body: '' } }}>
        <RichtextInput
          name="body"
          label="Summary"
          labels={LABELS}
          rules={{ required: 'Summary is required.' }}
        />
      </TestForm>,
    );
    await screen.findByRole('textbox', { name: 'Summary' });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Summary is required.')).toBeInTheDocument();
  });

  it('is not editable when disabled', async () => {
    render(
      <TestForm<{ body: string }> options={{ defaultValues: { body: '<p>Locked</p>' } }}>
        <RichtextInput name="body" label="Summary" labels={LABELS} disabled />
      </TestForm>,
    );
    const editor = await screen.findByRole('textbox', { name: 'Summary' });
    await waitFor(() => expect(editor).toHaveAttribute('contenteditable', 'false'));
    expect(screen.getByRole('button', { name: 'Bold' })).toBeDisabled();
  });

  it('only produces tags the server allowlist keeps', async () => {
    const { Editor } = await import('@tiptap/react');
    const editor = new Editor({
      extensions: richtextExtensions,
      content:
        '<h2>T</h2><p><strong>b</strong><em>i</em><u>u</u><s>s</s><code>c</code><a href="https://x.test">l</a></p><ul><li>a</li></ul><ol><li>b</li></ol><blockquote><p>q</p></blockquote><pre><code>p</code></pre><hr><p>a<br>b</p>',
    });
    const tags = [...editor.getHTML().matchAll(/<([a-z0-9]+)[\s>/]/g)].map((m) => m[1]);
    expect(tags.filter((t) => !SERVER_TAGS.has(t ?? ''))).toEqual([]);
    expect(editor.getHTML()).not.toMatch(/class=|style=/);
    editor.destroy();
  });

  it('drops javascript: links on load', async () => {
    const { Editor } = await import('@tiptap/react');
    const editor = new Editor({
      extensions: richtextExtensions,
      content: '<p><a href="javascript:alert(1)">x</a></p>',
    });
    expect(editor.getHTML()).not.toContain('javascript:');
    editor.destroy();
  });

  it('merges className onto the frame and fieldClassName onto the field', async () => {
    render(
      <TestForm<{ body: string }> options={{ defaultValues: { body: '' } }}>
        <RichtextInput
          name="body"
          label="Summary"
          labels={LABELS}
          className="max-h-96"
          fieldClassName="col-span-2"
        />
      </TestForm>,
    );
    await screen.findByRole('textbox', { name: 'Summary' });
    const frame = document.querySelector<HTMLElement>('[data-slot="richtext"]')!;
    expect(frame).toHaveClass('max-h-96', 'border');
    expect(frame.closest('[data-slot="field"]')).toHaveClass('col-span-2');
  });

  it('grows between the richtext limits with a sticky toolbar, and a caller class replaces a limit', async () => {
    const { rerender } = render(
      <TestForm<{ body: string }> options={{ defaultValues: { body: '' } }}>
        <RichtextInput name="body" label="Summary" labels={LABELS} />
      </TestForm>,
    );
    await screen.findByRole('textbox', { name: 'Summary' });
    const frame = document.querySelector<HTMLElement>('[data-slot="richtext"]')!;
    expect(frame).toHaveClass(
      'min-h-(--richtext-input-min-height)',
      'max-h-(--richtext-input-max-height)',
      'overflow-y-auto',
    );
    expect(frame.querySelector('[role="toolbar"]')).toHaveClass('sticky', 'top-0');
    rerender(
      <TestForm<{ body: string }> options={{ defaultValues: { body: '' } }}>
        <RichtextInput name="body" label="Summary" labels={LABELS} className="max-h-96" />
      </TestForm>,
    );
    expect(document.querySelector('[data-slot="richtext"]')).not.toHaveClass(
      'max-h-(--richtext-input-max-height)',
    );
  });
});

describe('RichtextInput and stored HTML in another form', () => {
  function DirtyFlag() {
    const { formState, watch, reset } = useFormContext<{ body: string }>();
    return (
      <>
        <output aria-label="dirty">{String(formState.isDirty)}</output>
        <output aria-label="value">{watch('body')}</output>
        <button type="button" onClick={() => reset({ body: '<p>Other<br />one</p>' })}>
          Load other
        </button>
      </>
    );
  }
  const open = async (body: string) => {
    render(
      <TestForm options={{ defaultValues: { body } }}>
        <RichtextInput name="body" label="Body" labels={LABELS} />
        <DirtyFlag />
      </TestForm>,
    );
    return editorOf(await screen.findByRole('textbox', { name: 'Body' }));
  };
  const dirty = () => screen.getByLabelText('dirty').textContent;
  const value = () => screen.getByLabelText('value').textContent;

  it.each([
    ['a line break as the server writes it', '<p>one<br />two</p>'],
    ['a last list', '<ul><li><p>one</p></li></ul>'],
    ['list items without a paragraph', '<p>Hi</p><ul><li>one</li></ul>'],
    ['another tag for bold', '<p><b>one</b></p>'],
  ])('loading and clicking into %s leaves the form unchanged', async (_, stored) => {
    const editor = await open(stored);
    act(() => void editor.commands.setTextSelection(1));
    expect(dirty()).toBe('false');
    expect(value()).toBe(stored);
  });

  it('writes an edit, and is the stored value again after undo', async () => {
    const stored = '<p>one<br />two</p>';
    const editor = await open(stored);
    act(() => void editor.commands.insertContentAt(1, 'X'));
    expect(value()).toBe('<p>Xone<br>two</p>');
    expect(dirty()).toBe('true');
    act(() => void editor.commands.undo());
    expect(value()).toBe(stored);
    expect(dirty()).toBe('false');
    act(() => void editor.commands.redo());
    expect(value()).toBe('<p>Xone<br>two</p>');
  });

  it('keeps an empty paragraph the user adds after a paragraph', async () => {
    const editor = await open('<p>one</p>');
    act(() => void editor.commands.insertContentAt(editor.state.doc.content.size, '<p></p>'));
    expect(value()).toBe('<p>one</p><p></p>');
  });

  it('compares with the new value after a reset', async () => {
    const editor = await open('<p>one</p>');
    await userEvent.click(screen.getByRole('button', { name: 'Load other' }));
    await waitFor(() => expect(editor.getText()).toContain('Other'));
    act(() => void editor.commands.setTextSelection(1));
    expect(value()).toBe('<p>Other<br />one</p>');
    expect(dirty()).toBe('false');
  });
});

describe('RichtextInput tools', () => {
  const TOOLS: readonly RichtextTool[] = ['bold', 'italic', 'bulletList', 'orderedList'];

  function renderWithTools(tools?: readonly RichtextTool[]) {
    render(
      <TestForm<{ body: string }> options={{ defaultValues: { body: '' } }}>
        <RichtextInput name="body" label="Summary" labels={LABELS} tools={tools} />
      </TestForm>,
    );
    return screen.findByRole('textbox', { name: 'Summary' });
  }

  it('shows only the listed tools', async () => {
    await renderWithTools(TOOLS);
    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' });
    const names = within(toolbar)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'));
    expect(names).toEqual(['Bold', 'Italic', 'Bullet list', 'Numbered list']);
  });

  it('keeps the full toolbar when tools is unset', async () => {
    await renderWithTools();
    expect(within(screen.getByRole('toolbar')).getAllByRole('button').length).toBeGreaterThan(
      TOOLS.length,
    );
  });

  it('drops a link, image and heading but keeps the text and listed marks', async () => {
    const textbox = await renderWithTools(TOOLS);
    const editor = editorOf(textbox);
    act(() => {
      editor.commands.insertContent(
        '<h1>Title</h1><p><a href="https://example.com">site</a> <strong>kept</strong></p><p><img src="https://example.com/a.png" alt="x"></p>',
      );
    });
    const html = editor.getHTML();
    expect(html).not.toMatch(/<a[ >]/);
    expect(html).not.toMatch(/<img/);
    expect(html).not.toMatch(/<h1/);
    expect(html).toContain('Title');
    expect(html).toContain('site');
    expect(html).toContain('<strong>kept</strong>');
  });
});

describe('link target and rel (RT-2)', () => {
  const roundTrip = async (html: string) => {
    const { Editor } = await import('@tiptap/react');
    const editor = new Editor({ extensions: richtextExtensions, content: html });
    const out = editor.getHTML();
    editor.destroy();
    return out;
  };

  it('keeps a stored link without target byte for byte', async () => {
    const html = '<p><a href="https://example.com/a">x</a></p>';
    expect(await roundTrip(html)).toBe(html);
  });

  it('writes target _blank with rel noopener noreferrer', async () => {
    expect(
      await roundTrip(
        '<p><a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a></p>',
      ),
    ).toBe('<p><a target="_blank" rel="noopener noreferrer" href="https://example.com">x</a></p>');
  });

  it('adds the rel to a pasted _blank link with none or another rel', async () => {
    expect(
      await roundTrip('<p><a href="https://e.com" target="_blank" rel="nofollow">x</a></p>'),
    ).toContain('rel="noopener noreferrer"');
  });

  it.each(['_top', '_self', 'frame', ''])('drops target %j and the rel with it', async (target) => {
    const out = await roundTrip(
      `<p><a href="https://e.com" target="${target}" rel="noopener noreferrer">x</a></p>`,
    );
    expect(out).toBe('<p><a href="https://e.com">x</a></p>');
  });
});

describe('link dialog (RT-1)', () => {
  const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'Link' }));
    return screen.findByRole('dialog', { name: 'Link dialog' });
  };
  const select = (textbox: HTMLElement, from: number, to: number) =>
    act(() => void editorOf(textbox).commands.setTextSelection({ from, to }));

  it('opens a dialog, never window.prompt, and inserts the address as the link text', async () => {
    const prompt = vi.spyOn(window, 'prompt');
    const user = userEvent.setup();
    const textbox = await renderEditor('<p>hi</p>');
    const dialog = await openDialog(user);
    await user.type(
      within(dialog).getByRole('textbox', { name: /Address/ }),
      'https://a.example/x',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(prompt).not.toHaveBeenCalled();
    expect(editorOf(textbox).getHTML()).toContain(
      '<a href="https://a.example/x">https://a.example/x</a>',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    prompt.mockRestore();
  });

  it('uses the Text field as the link text', async () => {
    const user = userEvent.setup();
    const textbox = await renderEditor('');
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByRole('textbox', { name: /Address/ }), 'mailto:a@b.example');
    await user.type(within(dialog).getByRole('textbox', { name: 'Text' }), 'Write us');
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(editorOf(textbox).getHTML()).toContain('<a href="mailto:a@b.example">Write us</a>');
  });

  it('links the selection and stores the new-tab option as target and rel', async () => {
    const user = userEvent.setup();
    const textbox = await renderEditor('<p>hello world</p>');
    select(textbox, 1, 6);
    const dialog = await openDialog(user);
    expect(within(dialog).queryByRole('textbox', { name: 'Text' })).toBeNull();
    await user.type(within(dialog).getByRole('textbox', { name: /Address/ }), 'https://a.example');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Open in a new tab' }));
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(editorOf(textbox).getHTML()).toBe(
      '<p><a target="_blank" rel="noopener noreferrer" href="https://a.example">hello</a> world</p>',
    );
  });

  it('puts https:// in front of a bare address and shows the full address as a hint', async () => {
    const user = userEvent.setup();
    const textbox = await renderEditor('<p>hello</p>');
    select(textbox, 1, 6);
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByRole('textbox', { name: /Address/ }), 'example.com/x');
    expect(within(dialog).getByText('Will be saved as https://example.com/x')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(editorOf(textbox).getHTML()).toContain('href="https://example.com/x"');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,x',
    '//evil.example',
    'a b',
    `https://${'a'.repeat(2100)}`,
  ])('keeps Apply disabled with an error for %#', async (address) => {
    const user = userEvent.setup();
    const textbox = await renderEditor('<p>hello</p>');
    select(textbox, 1, 6);
    const dialog = await openDialog(user);
    const input = within(dialog).getByRole('textbox', { name: /Address/ });
    await user.click(input);
    await user.paste(address);
    expect(within(dialog).getByRole('button', { name: 'Apply' })).toBeDisabled();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(editorOf(textbox).getHTML()).not.toContain('<a');
  });

  it('prefills the address and option at a link, hides Text, and replaces the whole link', async () => {
    const user = userEvent.setup();
    const textbox = await renderEditor(
      '<p><a href="https://old.example" target="_blank" rel="noopener noreferrer">linked text</a></p>',
    );
    select(textbox, 3, 3);
    const dialog = await openDialog(user);
    const input = within(dialog).getByRole('textbox', { name: /Address/ });
    expect(input).toHaveValue('https://old.example');
    expect(within(dialog).getByRole('checkbox', { name: 'Open in a new tab' })).toBeChecked();
    expect(within(dialog).queryByRole('textbox', { name: 'Text' })).toBeNull();
    await user.clear(input);
    await user.type(input, 'https://new.example');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Open in a new tab' }));
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(editorOf(textbox).getHTML()).toBe(
      '<p><a href="https://new.example">linked text</a></p>',
    );
  });

  it('shows Remove link only in a link, and it removes the whole link', async () => {
    const user = userEvent.setup();
    const textbox = await renderEditor('<p>plain <a href="https://a.example">linked</a></p>');
    select(textbox, 2, 2);
    let dialog = await openDialog(user);
    expect(within(dialog).queryByRole('button', { name: 'Remove link from text' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    select(textbox, 9, 9);
    dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Remove link from text' }));
    expect(editorOf(textbox).getHTML()).toBe('<p>plain linked</p>');
  });

  it('changes nothing on Cancel or Esc and returns focus to the editor', async () => {
    const user = userEvent.setup();
    const textbox = await renderEditor('<p>hello</p>');
    select(textbox, 1, 6);
    let dialog = await openDialog(user);
    await user.type(within(dialog).getByRole('textbox', { name: /Address/ }), 'https://a.example');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(editorOf(textbox).getHTML()).toBe('<p>hello</p>');
    await waitFor(() => expect(textbox).toHaveFocus());
    dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(editorOf(textbox).getHTML()).toBe('<p>hello</p>');
  });

  it('applies on Enter without submitting the surrounding form', async () => {
    const onValid = vi.fn<(values: { body: string }) => void>();
    const user = userEvent.setup();
    const textbox = await renderEditor('<p>hello</p>', onValid);
    select(textbox, 1, 6);
    const dialog = await openDialog(user);
    await user.type(
      within(dialog).getByRole('textbox', { name: /Address/ }),
      'https://a.example{Enter}',
    );
    expect(editorOf(textbox).getHTML()).toContain('href="https://a.example"');
    expect(onValid).not.toHaveBeenCalled();
  });
});

describe('external image dialog (RT-4)', () => {
  function Harness({ initial = '' }: { initial?: string }) {
    const editor = useEditor({
      extensions: buildRichtextExtensions(),
      content: initial,
      immediatelyRender: false,
      editorProps: { attributes: { role: 'textbox' } },
    });
    const [open, setOpen] = React.useState(true);
    return (
      <>
        <EditorContent editor={editor} />
        {editor && (
          <RichtextExternalImageDialog
            editor={editor}
            labels={LABELS.externalImageDialog}
            open={open}
            onOpenChange={setOpen}
          />
        )}
      </>
    );
  }

  const openDialog = async (initial?: string) => {
    render(<Harness {...(initial === undefined ? {} : { initial })} />);
    return screen.findByRole('dialog', { name: 'External image dialog' });
  };
  const insertButton = (dialog: HTMLElement) =>
    within(dialog).getByRole('button', { name: 'Insert external image' });
  const htmlOf = () => editorOf(document.querySelector('.ProseMirror') as HTMLElement).getHTML();

  it('disables Insert and shows the error for a refused address', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog();
    expect(insertButton(dialog)).toBeDisabled();
    await user.type(
      within(dialog).getByRole('textbox', { name: /Image address/ }),
      'http://a.example/x.png',
    );
    expect(within(dialog).getByText('Use https only.')).toBeInTheDocument();
    expect(insertButton(dialog)).toBeDisabled();
    expect(within(dialog).queryByRole('img')).toBeNull();
  });

  it('stores <img src alt> with no data-media-id and closes the dialog', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog();
    await user.type(
      within(dialog).getByRole('textbox', { name: /Image address/ }),
      'https://cdn.example/a.png',
    );
    await user.type(within(dialog).getByRole('textbox', { name: 'Alt text' }), 'A cat');
    expect(within(dialog).getByRole('img', { name: 'A cat' })).toHaveAttribute(
      'src',
      'https://cdn.example/a.png',
    );
    await user.click(insertButton(dialog));
    expect(htmlOf()).toContain('<img src="https://cdn.example/a.png" alt="A cat">');
    expect(htmlOf()).not.toContain('data-media-id');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stores the browser form of a typed address', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog();
    await user.type(
      within(dialog).getByRole('textbox', { name: /Image address/ }),
      'HTTPS://CDN.Example:443?v=1',
    );
    await user.click(insertButton(dialog));
    expect(htmlOf()).toContain('<img src="https://cdn.example/?v=1" alt="">');
  });

  it('stores a pasted or loaded external image in the browser form', async () => {
    await openDialog('<p><img src="https://CDN.EXAMPLE/a.png"></p>');
    await waitFor(() => expect(htmlOf()).toContain('<img src="https://cdn.example/a.png">'));
  });

  it('warns when the preview fails and keeps Insert enabled', async () => {
    const user = userEvent.setup();
    const dialog = await openDialog();
    await user.type(
      within(dialog).getByRole('textbox', { name: /Image address/ }),
      'https://cdn.example/missing.png',
    );
    fireEvent.error(dialog.querySelector('img') as HTMLImageElement);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Preview failed.');
    expect(insertButton(dialog)).toBeEnabled();
  });

  it('keeps a stored external image and drops one whose address is refused', async () => {
    await openDialog(
      '<p><img src="https://cdn.example/a.png" alt="ok"><img src="http://cdn.example/b.png"><img src="https://u:p@cdn.example/c.png"><img src="data:image/png;base64,AAAA"></p>',
    );
    await waitFor(() =>
      expect(htmlOf()).toContain('<img src="https://cdn.example/a.png" alt="ok">'),
    );
    expect(htmlOf().match(/<img /g)).toHaveLength(1);
  });

  it('keeps a library image with its media id', async () => {
    await openDialog('<p><img src="https://files.example/x.png" alt="" data-media-id="m1"></p>');
    await waitFor(() => expect(htmlOf()).toContain('data-media-id="m1"'));
  });
});
