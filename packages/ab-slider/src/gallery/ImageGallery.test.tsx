import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ImageGallery } from './ImageGallery';

const THUMB_PX = 40;
const STRIP_PX = 300;

/** jsdom has no layout: the strip root is `STRIP_PX` wide and every thumbnail slide `THUMB_PX`. */
function stubBrowserLayout(): void {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn<(payload?: unknown) => void>();
      disconnect = vi.fn<(payload?: unknown) => void>();
    },
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: query.includes('reduce') })),
  );
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('ab-slider__slide') ? THUMB_PX : STRIP_PX;
  });
}

beforeEach(stubBrowserLayout);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function imagesOf(count: number) {
  return Array.from({ length: count }, (_, at) => ({
    src: `https://cdn.example/${at + 1}.png`,
    alt: `Photo ${at + 1}`,
  }));
}

function mainImage(): HTMLImageElement {
  const main = document.querySelector<HTMLImageElement>('.ab-slider-gallery__main img');
  if (!main) throw new Error('no main image');
  return main;
}

describe('ImageGallery', () => {
  it('renders nothing for no image and a plain image for one', () => {
    const { container, rerender } = render(<ImageGallery images={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ImageGallery images={imagesOf(1)} />);
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'Photo 1' })).toBeInTheDocument();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('renders two images as two columns with their alt texts', () => {
    render(<ImageGallery images={imagesOf(2)} />);
    const group = screen.getByRole('group', { name: 'Image gallery' });
    expect(group).toHaveClass('ab-slider-gallery--pair');
    expect(
      within(group)
        .getAllByRole('img')
        .map((image) => image.getAttribute('alt')),
    ).toEqual(['Photo 1', 'Photo 2']);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the main image over the strip, without buttons when the thumbnails fit', () => {
    render(<ImageGallery images={imagesOf(5)} />);
    expect(mainImage()).toHaveAttribute('alt', 'Photo 1');
    expect(screen.getAllByRole('button', { name: /^Show image \d of 5$/ })).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'Previous image' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next image' })).toBeNull();
    expect(document.querySelector('.ab-slider-gallery__thumbs')).toHaveClass('ab-slider--inactive');
  });

  it('shows both buttons when the thumbnails overflow, disabled at the ends', () => {
    render(<ImageGallery images={imagesOf(20)} />);
    const previous = screen.getByRole('button', { name: 'Previous image' });
    const next = screen.getByRole('button', { name: 'Next image' });
    expect(previous).toBeDisabled();
    expect(next).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Show image 20 of 20' }));
    expect(previous).toBeEnabled();
    expect(next).toBeDisabled();
    expect(mainImage()).toHaveAttribute('alt', 'Photo 20');
  });

  it('moves one selection with a thumbnail click and with the buttons', () => {
    render(<ImageGallery images={imagesOf(20)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show image 4 of 20' }));
    expect(mainImage()).toHaveAttribute('src', 'https://cdn.example/4.png');
    expect(mainImage()).toHaveAttribute('alt', 'Photo 4');
    expect(screen.getByRole('button', { name: 'Show image 4 of 20' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Show image 1 of 20' })).not.toHaveAttribute(
      'aria-current',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next image' }));
    expect(mainImage()).toHaveAttribute('alt', 'Photo 5');
    fireEvent.click(screen.getByRole('button', { name: 'Previous image' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous image' }));
    expect(mainImage()).toHaveAttribute('alt', 'Photo 3');
  });

  it('selects a thumbnail with the keyboard (Enter on the button)', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    render(<ImageGallery images={imagesOf(5)} />);
    screen.getByRole('button', { name: 'Show image 3 of 5' }).focus();
    await user.keyboard('{Enter}');
    expect(mainImage()).toHaveAttribute('alt', 'Photo 3');
    await user.keyboard(' ');
    expect(mainImage()).toHaveAttribute('alt', 'Photo 3');
  });

  it('takes its texts from the labels prop', () => {
    render(
      <ImageGallery
        images={imagesOf(20)}
        labels={{
          gallery: 'Galerie',
          showImage: 'Bild {n} von {count}',
          previousImage: 'Zurück',
          nextImage: 'Weiter',
        }}
      />,
    );
    expect(screen.getByRole('group', { name: 'Galerie' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bild 2 von 20' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zurück' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Weiter' })).toBeInTheDocument();
  });

  it('keeps the selection inside the list when the images shrink', () => {
    const { rerender } = render(<ImageGallery images={imagesOf(5)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show image 5 of 5' }));
    rerender(<ImageGallery images={imagesOf(3)} />);
    expect(mainImage()).toHaveAttribute('alt', 'Photo 3');
  });

  it('hydrates the server markup without a warning', () => {
    const images = imagesOf(5);
    const html = renderToString(<ImageGallery images={images} />);
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.append(host);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let root: ReturnType<typeof hydrateRoot> | undefined;
    act(() => {
      root = hydrateRoot(host, <ImageGallery images={images} />);
    });
    expect(errors).not.toHaveBeenCalled();
    expect(host.querySelector('.ab-slider-gallery__main img')).toHaveAttribute('alt', 'Photo 1');
    act(() => root?.unmount());
    host.remove();
  });

  it('server markup has no buttons of the strip and the first image selected', () => {
    const html = renderToString(<ImageGallery images={imagesOf(20)} />);
    expect(html).not.toContain('Previous image');
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('alt="Photo 1"');
  });
});
