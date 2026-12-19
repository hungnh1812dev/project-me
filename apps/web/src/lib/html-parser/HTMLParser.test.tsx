// @vitest-environment jsdom
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { act, render } from '@testing-library/react';

import {
  CLOUDINARY_IMAGE_ORIGIN,
  RICHTEXT_TEXT_COLOR_HEXES,
} from '@/config/security/Security.constants';

import { HTMLParser, HTMLParserProvider } from './HTMLParser';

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
});
