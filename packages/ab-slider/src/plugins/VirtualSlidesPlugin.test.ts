import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSlider, type Slider } from '../engine';
import * as publicApi from '../index';
import { isVirtualActive, itemsOfSlides, VirtualSlidesPlugin } from './VirtualSlidesPlugin';

const SLIDE_PX = 100;
const ROOT_PX = 500;
const WINDOW_SIZE = 10;
const ITEM_COUNT = 1000;

beforeEach(() => {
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
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function buildRoot(slideCount: number): HTMLElement {
  const root = document.createElement('div');
  const track = document.createElement('div');
  for (let at = 0; at < slideCount; at += 1) track.appendChild(document.createElement('div'));
  root.appendChild(track);
  document.body.appendChild(root);
  return root;
}

interface Built {
  slider: Slider;
  plugin: VirtualSlidesPlugin;
  render: ReturnType<typeof vi.fn<(slide: HTMLElement, item: number) => void>>;
  shown: () => string[];
}

function build(options: { isLoop: boolean; itemCount?: number; slideCount?: number }): Built {
  const render = vi.fn<(slide: HTMLElement, item: number) => void>((slide, item) => {
    slide.textContent = String(item);
  });
  const plugin = new VirtualSlidesPlugin({
    windowSize: WINDOW_SIZE,
    itemCount: options.itemCount ?? ITEM_COUNT,
    renderItem: render,
  });
  const slider = createSlider(buildRoot(options.slideCount ?? WINDOW_SIZE), {
    ...(options.isLoop ? {} : { loop: false as const }),
    plugins: [plugin],
  });
  const shown = () => slider.slides.map((slide) => slide.textContent ?? '');
  return { slider, plugin, render, shown };
}

function selectedItemShown({ slider, shown }: Built): string | undefined {
  return shown()[slider.state.index];
}

describe('itemsOfSlides', () => {
  const base = { windowSize: WINDOW_SIZE, itemCount: ITEM_COUNT };

  it('loop: maps the window around the selected item at the start', () => {
    const items = itemsOfSlides({ ...base, itemIndex: 0, selectedSlide: 0, isLoop: true });
    expect(items).toEqual([0, 1, 2, 3, 4, 5, 996, 997, 998, 999]);
  });

  it('loop: wraps across the seam of the items at the end', () => {
    const items = itemsOfSlides({ ...base, itemIndex: 999, selectedSlide: 3, isLoop: true });
    expect(items[3]).toBe(999);
    expect(items[4]).toBe(0);
    expect(items[2]).toBe(998);
  });

  it('bounded: the window is consecutive items from itemIndex - selectedSlide', () => {
    const items = itemsOfSlides({ ...base, itemIndex: 500, selectedSlide: 5, isLoop: false });
    expect(items).toEqual([495, 496, 497, 498, 499, 500, 501, 502, 503, 504]);
  });
});

describe('isVirtualActive', () => {
  it('is on from windowSize + 4 items by default and off below minItems', () => {
    expect(isVirtualActive(14)).toBe(true);
    expect(isVirtualActive(13)).toBe(false);
    expect(isVirtualActive(30, 10, 40)).toBe(false);
  });
});

describe('VirtualSlidesPlugin in loop mode', () => {
  it('fills every slide once at setup', () => {
    const built = build({ isLoop: true });
    expect(built.render).toHaveBeenCalledTimes(WINDOW_SIZE);
    expect(built.shown()).toEqual(['0', '1', '2', '3', '4', '5', '996', '997', '998', '999']);
    expect(built.plugin.itemIndex).toBe(0);
  });

  it('follows the slide steps and renders only the slide whose item changed', () => {
    const built = build({ isLoop: true });
    built.render.mockClear();
    built.slider.slideNext({ durationS: 0 });
    expect(built.plugin.itemIndex).toBe(1);
    expect(built.render).toHaveBeenCalledTimes(1);
    expect(built.render).toHaveBeenCalledWith(built.slider.slides[6], 6);
    built.slider.slidePrev({ durationS: 0 });
    built.slider.slidePrev({ durationS: 0 });
    expect(built.plugin.itemIndex).toBe(999);
    expect(selectedItemShown(built)).toBe('999');
  });

  it('slideToItem(500) shows item 500 on the selected slide', () => {
    const built = build({ isLoop: true });
    built.plugin.slideToItem(500);
    expect(built.plugin.itemIndex).toBe(500);
    expect(selectedItemShown(built)).toBe('500');
    built.plugin.slideToItem(502);
    expect(built.plugin.itemIndex).toBe(502);
    expect(selectedItemShown(built)).toBe('502');
  });

  it('never removes or moves a DOM node (B12)', () => {
    const built = build({ isLoop: true });
    const nodes = [...built.slider.track.children];
    const observer = new MutationObserver(() => undefined);
    observer.observe(built.slider.track, { childList: true });
    built.plugin.slideToItem(500);
    built.slider.slideNext({ durationS: 0 });
    expect(observer.takeRecords()).toHaveLength(0);
    expect([...built.slider.track.children]).toEqual(nodes);
  });
});

describe('VirtualSlidesPlugin in bounded mode', () => {
  it('starts at item 0 with the first items', () => {
    const built = build({ isLoop: false });
    expect(built.shown().slice(0, 3)).toEqual(['0', '1', '2']);
    expect(built.plugin.itemIndex).toBe(0);
  });

  it('slideToItem(500) moves the window and shows item 500', () => {
    const built = build({ isLoop: false });
    built.plugin.slideToItem(500);
    expect(built.plugin.itemIndex).toBe(500);
    expect(selectedItemShown(built)).toBe('500');
  });

  it('clamps at both ends of the items', () => {
    const built = build({ isLoop: false });
    built.plugin.slideToItem(5000);
    expect(built.plugin.itemIndex).toBe(ITEM_COUNT - 1);
    expect(selectedItemShown(built)).toBe(String(ITEM_COUNT - 1));
    expect(built.shown().at(-1)).toBe(String(ITEM_COUNT - 1));
    built.plugin.slideToItem(-3);
    expect(built.plugin.itemIndex).toBe(0);
    expect(selectedItemShown(built)).toBe('0');
  });

  it('moves the window to the middle when the motion ends near its edge', () => {
    const built = build({ isLoop: false });
    built.plugin.slideToItem(500);
    built.slider.slideTo(built.slider.state.index + 3, { durationS: 0 });
    expect(built.plugin.itemIndex).toBe(503);
    expect(selectedItemShown(built)).toBe('503');
    expect(built.slider.state.index).toBeGreaterThanOrEqual(3);
    expect(built.slider.state.index).toBeLessThanOrEqual(6);
  });

  it('never removes or moves a DOM node (B12)', () => {
    const built = build({ isLoop: false });
    const nodes = [...built.slider.track.children];
    const observer = new MutationObserver(() => undefined);
    observer.observe(built.slider.track, { childList: true });
    built.plugin.slideToItem(500);
    built.slider.slideTo(8, { durationS: 0 });
    expect(observer.takeRecords()).toHaveLength(0);
    expect([...built.slider.track.children]).toEqual(nodes);
  });
});

describe('VirtualSlidesPlugin below minItems or with a wrong window', () => {
  it('does nothing below minItems: every item is a normal slide', () => {
    const built = build({ isLoop: true, itemCount: 12, slideCount: 12 });
    expect(built.render).not.toHaveBeenCalled();
    expect(built.plugin.isVirtual).toBe(false);
    built.plugin.slideToItem(7);
    expect(built.plugin.itemIndex).toBe(7);
    expect(built.slider.state.index).toBe(7);
  });

  it('warns once and does nothing when the slide count is not windowSize', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const built = build({ isLoop: true, slideCount: 8 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('windowSize');
    expect(built.render).not.toHaveBeenCalled();
  });

  it('is exported from the package entry', () => {
    expect(publicApi.VirtualSlidesPlugin).toBe(VirtualSlidesPlugin);
    expect(publicApi.itemsOfSlides).toBe(itemsOfSlides);
  });
});

describe('slide names (AS-42)', () => {
  it.each([true, false])(
    'count the items of the list, not the slide elements (loop %s)',
    (isLoop) => {
      const { slider, plugin } = build({ isLoop });
      const nameOfSelected = () => slider.slides[slider.state.index]?.getAttribute('aria-label');
      expect(nameOfSelected()).toBe(`1 of ${ITEM_COUNT}`);
      plugin.slideToItem(500);
      expect(nameOfSelected()).toBe(`501 of ${ITEM_COUNT}`);
    },
  );
});
