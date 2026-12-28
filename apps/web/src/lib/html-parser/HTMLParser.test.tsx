// @vitest-environment jsdom
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { act, cleanup, render, screen } from '@testing-library/react';
import { Element } from 'html-react-parser';

import {
  CLOUDINARY_IMAGE_ORIGIN,
  RICHTEXT_TEXT_COLOR_HEXES,
} from '@/config/security/Security.constants';

import { HTMLParser, HTMLParserProvider, type HTMLParserOptions } from './HTMLParser';

vi.mock('@/config/env/Server.env', () => ({
  allowedImageOrigins: () => [CLOUDINARY_IMAGE_ORIGIN],
}));

const PALETTE_COLOR = RICHTEXT_TEXT_COLOR_HEXES[0] ?? '';
const MEDIA_ID = '0197f3a0-7b1c-7c3e-8a52-0123456789ab';

describe('HTMLParser', () => {
  it('wraps the result in a div by default', () => {
    const { container } = render(<HTMLParser content="<p>Hi <strong>there</strong></p>" />);
    expect(container.firstElementChild?.tagName).toBe('DIV');
    expect(container.querySelector('div > p > strong')).toHaveTextContent('there');
  });

  it('wraps the result in the component given', () => {
    const { container } = render(<HTMLParser content="Hi <em>x</em>" component="span" />);
    expect(container.firstElementChild?.tagName).toBe('SPAN');
  });

  it('passes className to the wrapper', () => {
    const { container } = render(<HTMLParser content="<p>Hi</p>" className="x-class" />);
    expect(container.firstElementChild).toHaveClass('x-class');
  });

  it('renders no class attribute without className', () => {
    const { container } = render(<HTMLParser content="<p>Hi</p>" />);
    expect(container.firstElementChild).not.toHaveAttribute('class');
  });

  it.each([undefined, null, ''])('renders nothing for %j', (content) => {
    const { container } = render(<HTMLParser content={content} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('sanitizes before rendering', () => {
    const { container } = render(
      <HTMLParser content={'<p onclick="x()">a</p><script>alert(1)</script>'} />,
    );
    expect(container.innerHTML).toBe('<div><p>a</p></div>');
  });

  it('allows an image only on the origins of the provider', () => {
    const img = `<img src="${CLOUDINARY_IMAGE_ORIGIN}/a.png" data-media-id="${MEDIA_ID}">`;
    expect(render(<HTMLParser content={img} />).container.querySelector('img')).toBeNull();
    const { container } = render(
      <HTMLParserProvider imageOrigins={[CLOUDINARY_IMAGE_ORIGIN]}>
        <HTMLParser content={img} />
      </HTMLParserProvider>,
    );
    expect(container.querySelector('img')).not.toBeNull();
  });

  it('gives the same markup on the server render and in the browser', () => {
    const content = `<h2 style="text-align:center">T</h2><p><span style="color:${PALETTE_COLOR.toUpperCase()}">a</span> <a href="https://example.com" target="_blank">l</a><img src="${CLOUDINARY_IMAGE_ORIGIN}/a.png" data-media-id="${MEDIA_ID}"></p><script>x</script>`;
    const tree = (
      <HTMLParserProvider imageOrigins={[CLOUDINARY_IMAGE_ORIGIN]}>
        <HTMLParser content={content} className="c" />
      </HTMLParserProvider>
    );
    // React hoists an image preload link on the server; hydration starts from the elements only.
    const container = document.createElement('div');
    container.innerHTML = renderToString(tree).replace(/<link rel="preload"[^>]*>/, '');
    const serverHtml = container.innerHTML;
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    act(() => {
      hydrateRoot(container, tree);
    });
    expect(consoleError).not.toHaveBeenCalled();
    expect(container.querySelectorAll('*')).toHaveLength(
      new DOMParser().parseFromString(serverHtml, 'text/html').body.querySelectorAll('*').length,
    );
    consoleError.mockRestore();
  });

  describe('galleries', () => {
    const origins = [CLOUDINARY_IMAGE_ORIGIN];
    const image = (n: number) =>
      `<img src="${CLOUDINARY_IMAGE_ORIGIN}/${n}.png" alt="Photo ${n}" data-media-id="${MEDIA_ID}">`;
    const gallery = (count: number) =>
      `<div data-gallery="">${Array.from({ length: count }, (_, n) => image(n + 1)).join('')}</div>`;
    const renderWith = (content: string, parserOptions: HTMLParserOptions = {}) =>
      render(
        <HTMLParserProvider imageOrigins={origins}>
          <HTMLParser content={content} parserOptions={parserOptions} />
        </HTMLParserProvider>,
      );

    it('renders a gallery as the image gallery with its images', async () => {
      const { container } = renderWith(gallery(2));
      const group = await screen.findByRole('group', { name: 'Image gallery' });
      expect(group?.querySelectorAll('img')).toHaveLength(2);
      expect(container.querySelector('[data-gallery]')).toBeNull();
    });

    it('renders one image as a plain image', () => {
      const { container } = renderWith(gallery(1));
      expect(container.querySelectorAll('img')).toHaveLength(1);
      expect(container.querySelector('[aria-label="Image gallery"]')).toBeNull();
    });

    it('renders nothing for a gallery whose images are all refused', () => {
      const { container } = render(<HTMLParser content={gallery(2)} />);
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('[data-gallery]')).toBeNull();
      expect(container.querySelector('[aria-label="Image gallery"]')).toBeNull();
    });

    it('keeps the gallery when a caller replaces img', async () => {
      const replace: HTMLParserOptions['replace'] = (node) =>
        node instanceof Element && node.name === 'img' ? <b data-replaced /> : undefined;
      const { container } = renderWith(`${gallery(2)}${image(3)}`, { replace });
      await screen.findByRole('group', { name: 'Image gallery' });
      expect(container.querySelectorAll('[data-replaced]')).toHaveLength(1);
    });

    it('lets a caller replace the gallery div', () => {
      const replace: HTMLParserOptions['replace'] = (node) =>
        node instanceof Element && 'data-gallery' in node.attribs ? (
          <i data-own-gallery />
        ) : undefined;
      const { container } = renderWith(gallery(2), { replace });
      expect(container.querySelector('[data-own-gallery]')).not.toBeNull();
      expect(container.querySelector('[aria-label="Image gallery"]')).toBeNull();
    });

    it('gives the same markup on the server render and in the browser', async () => {
      renderWith(gallery(3));
      await screen.findByRole('group', { name: 'Image gallery' });
      cleanup();
      const tree = (
        <HTMLParserProvider imageOrigins={origins}>
          <HTMLParser content={`<p>a</p>${gallery(3)}`} />
        </HTMLParserProvider>
      );
      const container = document.createElement('div');
      container.innerHTML = renderToString(tree).replace(/<link rel="preload"[^>]*>/g, '');
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      act(() => {
        hydrateRoot(container, tree);
      });
      expect(consoleError).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it('loads the gallery code only for a content that shows a gallery', async () => {
      vi.resetModules();
      const loaded = vi.fn<() => void>();
      vi.doMock('@abyss/ab-slider/react', async (importOriginal) => {
        loaded();
        return importOriginal();
      });
      const fresh = await import('./HTMLParser');
      const { rerender } = render(
        <fresh.HTMLParserProvider imageOrigins={origins}>
          <fresh.HTMLParser content={`<p>a</p>${image(1)}${gallery(1)}`} />
        </fresh.HTMLParserProvider>,
      );
      expect(loaded).not.toHaveBeenCalled();
      rerender(
        <fresh.HTMLParserProvider imageOrigins={origins}>
          <fresh.HTMLParser content={gallery(2)} />
        </fresh.HTMLParserProvider>,
      );
      await screen.findByRole('group', { name: 'Image gallery' });
      expect(loaded).toHaveBeenCalledTimes(1);
      vi.doUnmock('@abyss/ab-slider/react');
    });
  });
});
