import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSlider, type SliderOptions, type SliderPlugin } from './Slider';
import { RESIZE_DEBOUNCE_MS, SLIDER_CLASS } from './Slider.constants';

const SLIDE_PX = 100;
let rootPx = 300;
let resizeCallbacks: Array<() => void> = [];
const observerDisconnect = vi.fn<(payload?: unknown) => void>();

class FakeResizeObserver {
  constructor(callback: () => void) {
    resizeCallbacks.push(callback);
  }
  observe = vi.fn<(payload?: unknown) => void>();
  disconnect = observerDisconnect;
}

function buildRoot(slideCount: number): HTMLElement {
  const root = document.createElement('div');
  const track = document.createElement('div');
  for (let i = 0; i < slideCount; i += 1) track.appendChild(document.createElement('div'));
  root.appendChild(track);
  document.body.appendChild(root);
  return root;
}

function resizeTo(px: number): void {
  rootPx = px;
  resizeCallbacks.forEach((callback) => callback());
  vi.advanceTimersByTime(RESIZE_DEBOUNCE_MS);
}

function snapshotDom(root: HTMLElement): string {
  return root.outerHTML;
}

beforeEach(() => {
  rootPx = 300;
  resizeCallbacks = [];
  vi.useFakeTimers();
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.parentElement === null || this.parentElement === document.body ? rootPx : SLIDE_PX;
  });
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('createSlider', () => {
  it('returns a ready slider with the default options', () => {
    const slider = createSlider(buildRoot(5));
    expect(slider.state).toMatchObject({ index: 0, count: 5, lastIndex: 4, isActive: true });
    expect(slider.state.offsets).toEqual([0, 1, 2, -2, -1]);
  });

  it('clamps initialIndex past the last slide (B4)', () => {
    expect(createSlider(buildRoot(5), { initialIndex: 99 }).state.index).toBe(4);
    expect(createSlider(buildRoot(5), { initialIndex: -3 }).state.index).toBe(0);
  });

  it('gives bounded mode and one warning for loop with fillEdges from JavaScript (B13)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const options = { loop: true, fillEdges: true } as unknown as SliderOptions;
    const slider = createSlider(buildRoot(5), options);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(slider.state.isAtStart).toBe(true);
    expect(slider.state.offsets).toEqual([0, 1, 2, 3, 4]);
  });

  it('merges labels over the defaults and sets the roles of AS-42', () => {
    const root = buildRoot(3);
    const slider = createSlider(root, { labels: { slider: 'galerie', slideOf: '{n}/{count}' } });
    expect(root.getAttribute('role')).toBe('region');
    expect(root.getAttribute('aria-roledescription')).toBe('galerie');
    expect(root.getAttribute('tabindex')).toBe('0');
    const [first, second] = slider.slides;
    expect(first?.getAttribute('role')).toBe('group');
    expect(first?.getAttribute('aria-roledescription')).toBe('slide');
    expect(first?.getAttribute('aria-label')).toBe('1/3');
    expect(first?.getAttribute('aria-current')).toBe('true');
    expect(second?.hasAttribute('aria-current')).toBe(false);
  });

  it('finds the track and slides as direct children and sets the classes of AS-41', () => {
    const root = buildRoot(3);
    root.querySelector('div > div')?.appendChild(document.createElement('span'));
    const slider = createSlider(root, { direction: 'vertical' });
    expect(slider.track).toBe(root.firstElementChild);
    expect(slider.slides).toHaveLength(3 + 1);
    expect(root.classList.contains(SLIDER_CLASS.root)).toBe(true);
    expect(root.classList.contains(SLIDER_CLASS.vertical)).toBe(true);
    expect(slider.track.classList.contains(SLIDER_CLASS.track)).toBe(true);
    expect(slider.slides.every((slide) => slide.classList.contains(SLIDER_CLASS.slide))).toBe(true);
  });

  it('throws when the root has no track', () => {
    expect(() => createSlider(document.createElement('div'))).toThrow(/track/);
  });
});

describe('events and state', () => {
  it('fires change per change; on returns a remover and off removes', () => {
    const slider = createSlider(buildRoot(5));
    const listener = vi.fn<(payload?: unknown) => void>();
    const remove = slider.on('change', listener);
    slider.slideTo(2);
    slider.slideTo(2);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ index: 2, previousIndex: 0 });
    remove();
    slider.slideTo(3);
    expect(listener).toHaveBeenCalledTimes(1);
    slider.on('change', listener);
    slider.off('change', listener);
    slider.slideTo(4);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('wraps in loop mode and clamps in bounded mode', () => {
    const loop = createSlider(buildRoot(5));
    loop.slideTo(-1);
    expect(loop.state.index).toBe(4);
    const bounded = createSlider(buildRoot(5), { loop: false });
    bounded.slideTo(9);
    expect(bounded.state).toMatchObject({ index: 4, isAtEnd: true, isAtStart: false });
  });

  it('returns a read-only snapshot', () => {
    const slider = createSlider(buildRoot(5));
    const state = slider.state as { index: number };
    expect(() => {
      state.index = 3;
    }).toThrow(/read only|Cannot assign/);
    expect(slider.state.index).toBe(0);
  });

  it('turns inactive and active again on resize with the same index', () => {
    const slider = createSlider(buildRoot(5), { initialIndex: 2 });
    const activeChange = vi.fn<(payload?: unknown) => void>();
    const resize = vi.fn<(payload?: unknown) => void>();
    slider.on('activeChange', activeChange);
    slider.on('resize', resize);
    resizeTo(600);
    expect(slider.state).toMatchObject({ isActive: false, index: 2 });
    expect(slider.root.classList.contains(SLIDER_CLASS.inactive)).toBe(true);
    expect(activeChange).toHaveBeenLastCalledWith({ isActive: false });
    slider.slideTo(4);
    expect(slider.state.index).toBe(2);
    resizeTo(300);
    expect(slider.state).toMatchObject({ isActive: true, index: 2 });
    expect(slider.root.classList.contains(SLIDER_CLASS.inactive)).toBe(false);
    expect(activeChange).toHaveBeenCalledTimes(2);
    expect(resize).toHaveBeenCalledTimes(2);
  });

  it('debounces resize and ignores a change on the other axis', () => {
    const slider = createSlider(buildRoot(5));
    const resize = vi.fn<(payload?: unknown) => void>();
    slider.on('resize', resize);
    resizeCallbacks.forEach((callback) => callback());
    vi.advanceTimersByTime(RESIZE_DEBOUNCE_MS);
    expect(resize).not.toHaveBeenCalled();
    rootPx = 250;
    resizeCallbacks.forEach((callback) => callback());
    rootPx = 260;
    resizeCallbacks.forEach((callback) => callback());
    vi.advanceTimersByTime(RESIZE_DEBOUNCE_MS - 1);
    expect(resize).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(resize).toHaveBeenCalledTimes(1);
  });

  it('refresh keeps the selected slide when it still exists', () => {
    const root = buildRoot(5);
    const slider = createSlider(root, { initialIndex: 2 });
    const selected = slider.slides[2];
    slider.track.removeChild(slider.slides[0] as HTMLElement);
    slider.track.appendChild(document.createElement('div'));
    slider.refresh();
    expect(slider.state.count).toBe(5);
    expect(slider.slides[slider.state.index]).toBe(selected);
    expect(slider.slides[4]?.getAttribute('aria-label')).toBe('5 of 5');
  });

  it('refresh clamps when the selected slide is gone', () => {
    const slider = createSlider(buildRoot(5), { initialIndex: 4 });
    slider.track.removeChild(slider.slides[4] as HTMLElement);
    slider.refresh();
    expect(slider.state).toMatchObject({ count: 4, index: 3 });
  });
});

describe('plugins', () => {
  it('calls setup, afterSetup, resize and destroy in the order of the flow', () => {
    const calls: string[] = [];
    const plugin: SliderPlugin = {
      setup: () => calls.push('setup'),
      afterSetup: () => calls.push('afterSetup'),
      update: () => calls.push('update'),
      resize: () => calls.push('resize'),
      destroy: () => calls.push('destroy'),
    };
    const slider = createSlider(buildRoot(5), { plugins: [plugin] });
    expect(calls).toEqual(['setup', 'update', 'resize', 'afterSetup']);
    calls.length = 0;
    slider.destroy();
    expect(calls).toEqual(['destroy']);
  });
});

describe('destroy', () => {
  it('leaves no listener, class, style or attribute behind (B1 to B3)', () => {
    const root = buildRoot(5);
    const before = snapshotDom(root);
    const slider = createSlider(root, { loop: false });
    slider.slideTo(3);
    expect(snapshotDom(root)).not.toBe(before);
    slider.destroy();
    expect(snapshotDom(root)).toBe(before);
    expect(observerDisconnect).toHaveBeenCalledTimes(1);
  });

  it('keeps attributes the app set before creating', () => {
    const root = buildRoot(2);
    root.setAttribute('aria-label', 'Photos');
    root.classList.add('mine');
    createSlider(root).destroy();
    expect(root.getAttribute('aria-label')).toBe('Photos');
    expect(root.className).toBe('mine');
  });

  it('cancels a pending resize and does nothing on a second call', () => {
    const slider = createSlider(buildRoot(5));
    const resize = vi.fn<(payload?: unknown) => void>();
    const destroyHook = vi.fn<(payload?: unknown) => void>();
    slider.on('resize', resize);
    rootPx = 250;
    resizeCallbacks.forEach((callback) => callback());
    slider.destroy();
    vi.advanceTimersByTime(RESIZE_DEBOUNCE_MS * 2);
    expect(resize).not.toHaveBeenCalled();
    const second = createSlider(buildRoot(2), { plugins: [{ destroy: destroyHook }] });
    second.destroy();
    second.destroy();
    expect(destroyHook).toHaveBeenCalledTimes(1);
    expect(observerDisconnect).toHaveBeenCalledTimes(2);
  });

  it('lets a new slider on the same root fire change once per change', () => {
    const root = buildRoot(5);
    const first = createSlider(root);
    const firstListener = vi.fn<(payload?: unknown) => void>();
    first.on('change', firstListener);
    first.destroy();
    const second = createSlider(root);
    const secondListener = vi.fn<(payload?: unknown) => void>();
    second.on('change', secondListener);
    second.slideTo(1);
    expect(secondListener).toHaveBeenCalledTimes(1);
    expect(firstListener).not.toHaveBeenCalled();
    first.slideTo(2);
    expect(second.state.index).toBe(1);
  });
});
