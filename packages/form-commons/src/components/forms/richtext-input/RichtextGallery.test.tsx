import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NodeSelection } from '@tiptap/pm/state';
import type { Editor } from '@tiptap/react';
import { vi } from 'vitest';

import {
  RichtextInput,
  RichtextView,
  type GallerySource,
  type RenderGallery,
  type RichtextTool,
} from '.';
import { TestForm } from '../../../../test/TestForm.fixture';
import { LABELS } from './Richtext.fixture';
import type { RichtextImage } from './RichtextToolbar';

const IMAGES: RichtextImage[] = [
  { src: 'https://cdn.example/a.png', alt: 'A', mediaId: 'm1' },
  { src: 'https://cdn.example/b.png', alt: 'B', mediaId: 'm2' },
  { src: 'https://cdn.example/c.png', alt: 'C', mediaId: 'm3' },
];

const imageHtml = ({ src, alt, mediaId }: RichtextImage) =>
  `<img src="${src}" alt="${alt}" data-media-id="${mediaId}">`;
const galleryHtml = (images: RichtextImage[]) =>
  `<div data-gallery="">${images.map(imageHtml).join('')}</div>`;

const editorOf = (element: HTMLElement) => (element as HTMLElement & { editor: Editor }).editor;

interface RenderOptions {
  body?: string;
  gallerySource?: GallerySource;
  renderGallery?: RenderGallery;
  tools?: readonly RichtextTool[];
}

async function renderEditor({ body = '', ...props }: RenderOptions = {}) {
  render(
    <TestForm<{ body: string }> options={{ defaultValues: { body } }}>
      <RichtextInput name="body" label="Summary" labels={LABELS} {...props} />
    </TestForm>,
  );
  return editorOf(await screen.findByRole('textbox', { name: 'Summary' }));
}

const selectGallery = (editor: Editor) => {
  let position = -1;
  editor.state.doc.forEach((node, offset) => {
    if (node.type.name === 'gallery') position = offset;
  });
  act(() => {
    editor.view.dispatch(
      editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, position)),
    );
  });
};

describe('RichtextGallery', () => {
  it('keeps a stored gallery unchanged on load and save', async () => {
    const editor = await renderEditor({ body: `<p>Intro</p>${galleryHtml(IMAGES)}` });
    expect(editor.getHTML()).toContain(galleryHtml(IMAGES));
  });

  it('keeps only library images and drops a gallery left with none', async () => {
    const editor = await renderEditor({
      body: `<div data-gallery=""><img src="https://cdn.example/x.png" alt="X"></div><p>T</p><div data-gallery="">${imageHtml(IMAGES[0]!)}<img src="https://cdn.example/x.png" alt="X"></div>`,
    });
    expect(editor.getHTML()).toContain(galleryHtml([IMAGES[0]!]));
    expect(editor.getHTML().match(/data-gallery/g)).toHaveLength(1);
  });

  it('drops a pasted gallery when the field leaves out the gallery tool', async () => {
    const editor = await renderEditor({
      body: `<p>Text</p>${galleryHtml(IMAGES)}`,
      tools: ['bold', 'image'],
    });
    expect(editor.getHTML()).not.toContain('data-gallery');
  });

  it('shows the "Image gallery" button only with a gallery source', async () => {
    await renderEditor();
    expect(screen.queryByRole('button', { name: 'Image gallery' })).toBeNull();
  });

  it('inserts a gallery after the list it was asked for in, never inside it', async () => {
    const user = userEvent.setup();
    const gallerySource: GallerySource = (_current, save) => save(IMAGES);
    const editor = await renderEditor({ body: '<ul><li><p>One</p></li></ul>', gallerySource });
    act(() => void editor.commands.setTextSelection(5));
    await user.click(screen.getByRole('button', { name: 'Image gallery' }));
    expect(editor.getHTML()).toContain(`</ul>${galleryHtml(IMAGES)}`);
    expect(editor.getHTML().indexOf('data-gallery')).toBeGreaterThan(
      editor.getHTML().indexOf('</ul>'),
    );
  });

  it('refuses a gallery in a quote and lands it after the quote', async () => {
    const user = userEvent.setup();
    const gallerySource: GallerySource = (_current, save) => save(IMAGES);
    const editor = await renderEditor({
      body: '<blockquote><p>Said</p></blockquote>',
      gallerySource,
    });
    act(() => void editor.commands.setTextSelection(3));
    await user.click(screen.getByRole('button', { name: 'Image gallery' }));
    expect(editor.getHTML()).toContain(`</blockquote>${galleryHtml(IMAGES)}`);
  });

  it('treats insert, edit and remove each as one undo step', async () => {
    const user = userEvent.setup();
    const gallerySource: GallerySource = vi.fn<GallerySource>((_current, save) =>
      save(IMAGES.slice(0, 2)),
    );
    const editor = await renderEditor({ body: '<p>Intro</p>', gallerySource });
    await user.click(screen.getByRole('button', { name: 'Image gallery' }));
    expect(editor.getHTML()).toContain(galleryHtml(IMAGES.slice(0, 2)));
    act(() => void editor.commands.undo());
    expect(editor.getHTML()).not.toContain('data-gallery');
    act(() => void editor.commands.redo());
    expect(editor.getHTML()).toContain(galleryHtml(IMAGES.slice(0, 2)));

    selectGallery(editor);
    await user.click(await screen.findByRole('button', { name: 'Remove gallery' }));
    expect(editor.getHTML()).not.toContain('data-gallery');
    act(() => void editor.commands.undo());
    expect(editor.getHTML()).toContain(galleryHtml(IMAGES.slice(0, 2)));
  });

  it('edits a selected gallery with its images in order and replaces it on save', async () => {
    const user = userEvent.setup();
    const reordered = [IMAGES[2]!, IMAGES[0]!];
    const gallerySource: GallerySource = vi.fn<GallerySource>((_current, save) => save(reordered));
    const editor = await renderEditor({ body: galleryHtml(IMAGES.slice(0, 2)), gallerySource });
    selectGallery(editor);
    await user.click(await screen.findByRole('button', { name: 'Edit gallery' }));
    expect(gallerySource).toHaveBeenCalledWith(IMAGES.slice(0, 2), expect.any(Function));
    expect(editor.getHTML()).toContain(galleryHtml(reordered));
    act(() => void editor.commands.undo());
    expect(editor.getHTML()).toContain(galleryHtml(IMAGES.slice(0, 2)));
  });

  it('removes a selected gallery as one block with Backspace', async () => {
    const user = userEvent.setup();
    const editor = await renderEditor({ body: `<p>Intro</p>${galleryHtml(IMAGES)}` });
    selectGallery(editor);
    act(() => editor.view.dom.focus());
    await user.keyboard('{Backspace}');
    expect(editor.getHTML()).not.toContain('data-gallery');
    expect(editor.getHTML()).toContain('Intro');
  });

  it('shows no actions until the gallery is selected', async () => {
    const editor = await renderEditor({
      body: `<p>Intro</p>${galleryHtml(IMAGES)}`,
      gallerySource: vi.fn<GallerySource>(),
    });
    expect(screen.queryByRole('button', { name: 'Edit gallery' })).toBeNull();
    selectGallery(editor);
    expect(await screen.findByRole('button', { name: 'Remove gallery' })).toBeInTheDocument();
  });

  it('shows a row of thumbnails when the host gives no renderer', async () => {
    await renderEditor({ body: galleryHtml(IMAGES) });
    const group = await screen.findByRole('group', { name: 'Image gallery block' });
    expect(
      within(group)
        .getAllByRole('img')
        .map((image) => image.getAttribute('alt')),
    ).toEqual(['A', 'B', 'C']);
  });

  it('calls the renderer with the images in order', async () => {
    const renderGallery = vi.fn<RenderGallery>((images) => (
      <p data-testid="custom">{images.map((image) => image.alt).join('+')}</p>
    ));
    await renderEditor({ body: galleryHtml(IMAGES), renderGallery });
    expect(await screen.findByTestId('custom')).toHaveTextContent('A+B+C');
    expect(renderGallery).toHaveBeenCalledWith(IMAGES);
  });
});

describe('RichtextView with a gallery', () => {
  it('shows the gallery through the renderer', async () => {
    render(
      <RichtextView
        label="Note"
        html={`<p>Hi</p>${galleryHtml(IMAGES)}`}
        renderGallery={(images) => <p data-testid="custom">{images.length} images</p>}
      />,
    );
    expect(await screen.findByTestId('custom')).toHaveTextContent('3 images');
  });

  it('shows a row of thumbnails without a renderer', async () => {
    render(<RichtextView label="Note" html={galleryHtml(IMAGES)} />);
    await waitFor(() =>
      expect(document.querySelectorAll('[data-slot="richtext-gallery"] img')).toHaveLength(3),
    );
  });

  it('shows no gallery when the gallery tool is left out', async () => {
    render(<RichtextView label="Note" html={`<p>Hi</p>${galleryHtml(IMAGES)}`} tools={['bold']} />);
    await screen.findByText('Hi');
    expect(document.querySelector('img')).toBeNull();
  });
});
