import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSlider } from '../engine';
import { useSliderState } from './useSliderState';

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

beforeEach(stubBrowserLayout);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function makeSlider() {
  const root = document.createElement('div');
  const track = document.createElement('div');
  for (let at = 0; at < 6; at += 1) track.append(document.createElement('div'));
  root.append(track);
  document.body.append(root);
  return createSlider(root, { loop: false });
}

describe('useSliderState', () => {
  it('returns the empty state for an undefined slider', () => {
    const { result } = renderHook(() => useSliderState(undefined));
    expect(result.current).toMatchObject({ index: 0, count: 0, isActive: false });
  });

  it('follows the slider on each change', () => {
    const slider = makeSlider();
    const { result } = renderHook(() => useSliderState(slider));
    expect(result.current.index).toBe(0);
    expect(result.current.isAtStart).toBe(true);
    act(() => slider.slideTo(1, { durationS: 0 }));
    expect(result.current.index).toBe(1);
    expect(result.current.isAtStart).toBe(false);
    slider.destroy();
  });
});
