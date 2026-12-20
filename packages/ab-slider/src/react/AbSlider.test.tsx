import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as engine from '../engine';
import { AbSlider } from './AbSlider';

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
});
