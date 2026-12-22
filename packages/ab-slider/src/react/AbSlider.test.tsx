import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as engine from '../engine';
import { AbSlider, type AbSliderProps } from './AbSlider';

type Slider = engine.Slider;

const created: Slider[] = [];

const SLIDE_PX = 100;
const ROOT_PX = 300;

/** jsdom has no layout: fixed sizes, no resize observer, and reduced motion so moves are instant. */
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
    return this.parentElement === null || this.parentElement === document.body ? ROOT_PX : SLIDE_PX;
  });
}

beforeEach(() => {
  stubBrowserLayout();
  const real = engine.createSlider;
  vi.spyOn(engine, 'createSlider').mockImplementation((root, options) => {
    const slider = real(root, options);
    created.push(slider);
    return slider;
  });
});

afterEach(() => {
  created.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function slides(count: number) {
  return Array.from({ length: count }, (_, at) => <div key={`s${at}`}>slide {at + 1}</div>);
}

describe('AbSlider', () => {
  it('renders root, track and one engine slide per child with the label', () => {
    render(<AbSlider label="Gallery">{slides(3)}</AbSlider>);
    const root = screen.getByRole('region', { name: 'Gallery' });
    expect(root).toHaveClass('ab-slider');
    expect(root.querySelector('.ab-slider__track')?.children).toHaveLength(3);
    expect(created).toHaveLength(1);
  });

  it('groups children into columns of rows items', () => {
    render(
      <AbSlider rows={2} classNames={{ column: 'my-column' }}>
        {slides(5)}
      </AbSlider>,
    );
    const track = document.querySelector('.ab-slider__track');
    expect(track?.children).toHaveLength(3);
    expect(track?.children[0]).toHaveClass('ab-slider__column', 'my-column');
    expect(track?.children[0]?.children).toHaveLength(2);
  });

  it('calls the latest handler on the next change without recreating the slider', () => {
    const first = vi.fn<(payload: engine.SliderEventMap['change']) => void>();
    const second = vi.fn<(payload: engine.SliderEventMap['change']) => void>();
    const { rerender } = render(<AbSlider onChange={first}>{slides(3)}</AbSlider>);
    rerender(<AbSlider onChange={second}>{slides(3)}</AbSlider>);
    expect(created).toHaveLength(1);
    act(() => created[0]?.slideTo(1, { durationS: 0 }));
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('calls onReady once with the slider', () => {
    const onReady = vi.fn<(slider: Slider) => void>();
    render(<AbSlider onReady={onReady}>{slides(2)}</AbSlider>);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledWith(created[0]);
  });

  it('refreshes when the children count changes and keeps the selected slide', () => {
    const { rerender } = render(<AbSlider>{slides(3)}</AbSlider>);
    const slider = created[0];
    if (!slider) throw new Error('no slider');
    const refresh = vi.spyOn(slider, 'refresh');
    act(() => slider.slideTo(1, { durationS: 0 }));
    rerender(<AbSlider>{slides(4)}</AbSlider>);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(created).toHaveLength(1);
    expect(slider.state.index).toBe(1);
  });

  it('recreates on an option value change and keeps the index', () => {
    const { rerender } = render(<AbSlider options={{ loop: false }}>{slides(4)}</AbSlider>);
    act(() => created[0]?.slideTo(2, { durationS: 0 }));
    rerender(<AbSlider options={{ loop: false, align: 'center' }}>{slides(4)}</AbSlider>);
    expect(created).toHaveLength(2);
    expect(created[1]?.state.index).toBe(2);
  });

  it('does not recreate for a new options object with equal values', () => {
    const { rerender } = render(
      <AbSlider options={{ loop: false, labels: { slider: 'a' } }}>{slides(3)}</AbSlider>,
    );
    rerender(<AbSlider options={{ loop: false, labels: { slider: 'a' } }}>{slides(3)}</AbSlider>);
    expect(created).toHaveLength(1);
  });

  it('creates no slider when enabled is false and renders the inactive wrapper', () => {
    const { container } = render(<AbSlider enabled={false}>{slides(2)}</AbSlider>);
    expect(created).toHaveLength(0);
    expect(container.firstElementChild).toHaveClass('ab-slider--inactive');
    expect(screen.getByText('slide 2')).toBeInTheDocument();
  });

  it('destroys the slider on unmount', () => {
    const { unmount } = render(<AbSlider>{slides(2)}</AbSlider>);
    const slider = created[0];
    if (!slider) throw new Error('no slider');
    const destroy = vi.spyOn(slider, 'destroy');
    unmount();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  describe('virtual slides (AS-27)', () => {
    const ITEMS = 1000;
    const WINDOW = 10;
    const renderItem = (itemIndex: number) => <span>{`item ${itemIndex}`}</span>;

    function virtualSlider(isLoop: boolean, onReady?: AbSliderProps['onReady']) {
      return (
        <AbSlider
          options={isLoop ? {} : { loop: false }}
          itemCount={ITEMS}
          renderItem={renderItem}
          {...(onReady ? { onReady } : {})}
        />
      );
    }

    it('renders windowSize slide elements for 1000 items and fills the first ones', () => {
      render(virtualSlider(true));
      const track = document.querySelector('.ab-slider__track');
      expect(track?.children).toHaveLength(WINDOW);
      expect(screen.getByText('item 0')).toBeInTheDocument();
      expect(screen.getByText('item 5')).toBeInTheDocument();
      expect(screen.getByText('item 996')).toBeInTheDocument();
    });

    it.each([true, false])('slideToItem(500) shows item 500 (loop %s)', (isLoop) => {
      let virtual: Parameters<NonNullable<AbSliderProps['onReady']>>[1];
      render(
        virtualSlider(isLoop, (_slider, handle) => {
          virtual = handle;
        }),
      );
      act(() => virtual?.slideToItem(500));
      expect(virtual?.itemIndex).toBe(500);
      expect(screen.getByText('item 500')).toBeInTheDocument();
      const slider = created[0];
      const selected = slider?.slides[slider.state.index];
      expect(selected?.textContent).toBe('item 500');
    });

    it('logs no React error when the page unmounts', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { unmount } = render(virtualSlider(true));
      unmount();
      expect(error).not.toHaveBeenCalled();
    });

    it('renders every item as a normal slide below minItems', () => {
      let virtual: Parameters<NonNullable<AbSliderProps['onReady']>>[1];
      render(
        <AbSlider
          itemCount={12}
          renderItem={renderItem}
          onReady={(_slider, handle) => {
            virtual = handle;
          }}
        />,
      );
      expect(document.querySelector('.ab-slider__track')?.children).toHaveLength(12);
      expect(screen.getByText('item 11')).toBeInTheDocument();
      expect(virtual?.isVirtual).toBe(false);
    });
  });
});
