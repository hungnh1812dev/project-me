import { gsap } from 'gsap';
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
    expect(slider.state.offsets).toEqual([0, 1, 2, 3, -1]);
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
    slider.slideTo(2, { durationS: 0 });
    slider.slideTo(2, { durationS: 0 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ index: 2, previousIndex: 0 });
    remove();
    slider.slideTo(3, { durationS: 0 });
    expect(listener).toHaveBeenCalledTimes(1);
    slider.on('change', listener);
    slider.off('change', listener);
    slider.slideTo(4, { durationS: 0 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('wraps in loop mode and clamps in bounded mode', () => {
    const loop = createSlider(buildRoot(5));
    loop.slideTo(-1, { durationS: 0 });
    expect(loop.state.index).toBe(4);
    const bounded = createSlider(buildRoot(5), { loop: false });
    bounded.slideTo(9, { durationS: 0 });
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
    slider.slideTo(4, { durationS: 0 });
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
    slider.slideTo(3, { durationS: 0 });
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
    second.slideTo(1, { durationS: 0 });
    expect(secondListener).toHaveBeenCalledTimes(1);
    expect(firstListener).not.toHaveBeenCalled();
    first.slideTo(2, { durationS: 0 });
    expect(second.state.index).toBe(1);
  });
});

function stubReducedMotion(isReduced: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: isReduced && query.includes('reduce') })),
  );
}

const FRAME_MS = 16;

/** Steps GSAP's root timeline by hand, so animated moves do not depend on wall-clock timing. */
function waitMs(ms: number): Promise<void> {
  for (let elapsed = 0; elapsed < ms; elapsed += FRAME_MS) {
    gsap.updateRoot(gsap.globalTimeline.time() + FRAME_MS / 1000);
  }
  vi.advanceTimersByTime(ms);
  return Promise.resolve();
}

function trackIndexes(slider: ReturnType<typeof createSlider>): number[] {
  const seen: number[] = [];
  slider.on('change', ({ index }) => seen.push(index));
  return seen;
}

describe('movement', () => {
  it('jumps with durationS 0 and fires change once', () => {
    const slider = createSlider(buildRoot(5));
    const change = vi.fn<(payload?: unknown) => void>();
    slider.on('change', change);
    slider.slideTo(3, { durationS: 0 });
    expect(slider.state.index).toBe(3);
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith({ index: 3, previousIndex: 0 });
  });

  it.each([
    [2, 1, 1],
    [3, 2, 2],
    [3, 1, 1],
    [10, 7, 7],
    [10, 8, 8],
  ])('takes the shortest way in a loop of %i slides from 0 to %i', (count, target) => {
    rootPx = SLIDE_PX;
    const slider = createSlider(buildRoot(count));
    slider.slideTo(target, { durationS: 0 });
    expect(slider.state.index).toBe(target);
    const offsets = slider.state.offsets;
    expect(offsets[target]).toBe(0);
    expect(Math.max(...offsets.map(Math.abs))).toBeLessThanOrEqual(count / 2);
  });

  it('goes the short way round: 0 to 9 of 10 is one step back', async () => {
    const slider = createSlider(buildRoot(10));
    const moves: number[] = [];
    slider.on('move', () => moves.push(slider.state.offsets[0] ?? 0));
    slider.slideTo(9, { durationS: 0.1 });
    await waitMs(300);
    expect(slider.state.index).toBe(9);
    expect(moves.every((offset) => offset >= 0 && offset <= 1.01)).toBe(true);
    expect(slider.state.offsets[0]).toBe(1);
  });

  it('slideNext and slidePrev wrap in a loop and clamp when bounded', () => {
    const loop = createSlider(buildRoot(5));
    loop.slidePrev({ durationS: 0 });
    expect(loop.state.index).toBe(4);
    loop.slideNext({ durationS: 0 });
    expect(loop.state.index).toBe(0);
    const bounded = createSlider(buildRoot(5), { loop: false });
    bounded.slidePrev({ durationS: 0 });
    expect(bounded.state).toMatchObject({ index: 0, isAtStart: true });
    bounded.slideTo(4, { durationS: 0 });
    bounded.slideNext({ durationS: 0 });
    expect(bounded.state).toMatchObject({ index: 4, isAtEnd: true });
    expect(bounded.root.classList.contains(SLIDER_CLASS.atEnd)).toBe(true);
    bounded.slideTo(1, { durationS: 0 });
    expect(bounded.root.classList.contains(SLIDER_CLASS.atEnd)).toBe(false);
  });

  it('stops at lastIndex with fillEdges', () => {
    const slider = createSlider(buildRoot(5), { loop: false, fillEdges: true });
    slider.slideTo(4, { durationS: 0 });
    expect(slider.state).toMatchObject({ index: 2, lastIndex: 2, isAtEnd: true });
  });

  it('animates a move: change per slide passed, moving frames, then one idle', async () => {
    const slider = createSlider(buildRoot(5));
    const change = trackIndexes(slider);
    const motions: string[] = [];
    slider.on('move', ({ motion }) => motions.push(motion));
    slider.slideTo(2, { durationS: 0.2 });
    expect(slider.state.index).toBe(0);
    await waitMs(500);
    expect(slider.state.index).toBe(2);
    expect(change).toEqual([1, 2]);
    expect(motions.filter((motion) => motion === 'idle')).toHaveLength(1);
    expect(motions.at(-1)).toBe('idle');
    expect(motions.includes('moving')).toBe(true);
  });

  it('ends an animated fillEdges move exactly at the end position', async () => {
    rootPx = SLIDE_PX * 3 - 1;
    const slider = createSlider(buildRoot(8), {
      loop: false,
      fillEdges: true,
      snapEase: 'power2.out',
    });
    const isIdle = new Promise<void>((resolve) => {
      slider.on('move', ({ motion }) => {
        if (motion === 'idle') resolve();
      });
    });
    vi.useRealTimers();
    // Earlier tests leave the ticker's wake-up on a fake timer.
    gsap.ticker.wake();
    slider.slideTo(7, { durationS: 0.1 });
    await isIdle;
    expect(slider.state).toMatchObject({ index: 6, lastIndex: 6, isAtEnd: true });
  });

  it('jumps under prefers-reduced-motion (AS-15)', () => {
    stubReducedMotion(true);
    const slider = createSlider(buildRoot(5));
    const motions: string[] = [];
    slider.on('move', ({ motion }) => motions.push(motion));
    slider.slideTo(3);
    expect(slider.state.index).toBe(3);
    expect(motions).toEqual(['idle']);
  });

  it('places the slides at the offsets of the moved position', () => {
    const slider = createSlider(buildRoot(5), { align: 'center' });
    slider.slideTo(2, { durationS: 0 });
    expect(slider.state.offsets).toEqual([-2, -1, 0, 1, 2]);
    expect(slider.slides[2]?.style.transform).toBe('translate3d(100px, 0, 0)');
    expect(slider.slides[3]?.style.transform).toBe('translate3d(200px, 0, 0)');
  });

  it('lets a plugin slideTo or snapTo returning true take the move over', () => {
    const takeSlideTo: SliderPlugin = { slideTo: () => true };
    const first = createSlider(buildRoot(5), { plugins: [takeSlideTo] });
    first.slideTo(3, { durationS: 0 });
    expect(first.state.index).toBe(0);
    const takeSnap: SliderPlugin = { snapTo: () => true };
    const second = createSlider(buildRoot(5), { plugins: [takeSnap] });
    second.slideTo(3, { durationS: 0 });
    expect(second.state.index).toBe(0);
    const passThrough: SliderPlugin = { slideTo: () => undefined, snapTo: () => false };
    const third = createSlider(buildRoot(5), { plugins: [passThrough] });
    third.slideTo(3, { durationS: 0 });
    expect(third.state.index).toBe(3);
  });

  it('calls each plugin update on every frame', () => {
    const update = vi.fn<(payload?: unknown) => void>();
    const slider = createSlider(buildRoot(5), { plugins: [{ update }] });
    update.mockClear();
    slider.slideTo(1, { durationS: 0 });
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('leaves no live tween after destroy', async () => {
    const before = gsap.globalTimeline.getChildren(true, true, true).length;
    const slider = createSlider(buildRoot(5));
    slider.slideTo(3, { durationS: 0.2 });
    await waitMs(60);
    slider.destroy();
    const move = vi.fn<(payload?: unknown) => void>();
    slider.on('move', move);
    await waitMs(400);
    expect(move).not.toHaveBeenCalled();
    expect(gsap.globalTimeline.getChildren(true, true, true).length).toBeLessThanOrEqual(before);
  });
});

describe('spring settle', () => {
  function trackPositions(slider: ReturnType<typeof createSlider>): number[] {
    const positions: number[] = [];
    // Offset 0 of the first slide is minus its distance from the selected position.
    slider.on('move', () => positions.push(-(slider.state.offsets[0] ?? 0)));
    return positions;
  }

  it('keeps ease as the default settle', () => {
    const slider = createSlider(buildRoot(5));
    slider.slideNext();
    slider.slideNext();
    expect(slider.state.index).toBe(0);
  });

  it('moves one slide without overshoot and is at rest within 1.2 s', async () => {
    const slider = createSlider(buildRoot(10), { settle: 'spring', loop: false });
    const positions = trackPositions(slider);
    const motions: string[] = [];
    slider.on('move', ({ motion }) => motions.push(motion));
    slider.slideNext();
    await waitMs(1200 + FRAME_MS);
    expect(slider.state.index).toBe(1);
    expect(motions.at(-1)).toBe('idle');
    expect(Math.max(...positions)).toBeLessThanOrEqual(1);
    expect(slider.state.offsets[1]).toBe(0);
  });

  it('ends two slides on after two quick slideNext calls', async () => {
    const slider = createSlider(buildRoot(10), { settle: 'spring', loop: false });
    slider.slideNext();
    await waitMs(100);
    slider.slideNext();
    await waitMs(1300);
    expect(slider.state.index).toBe(2);
  });

  it('starts a new move from the present place and never moves back first', async () => {
    const slider = createSlider(buildRoot(10), { settle: 'spring', loop: false });
    const positions = trackPositions(slider);
    slider.slideNext();
    await waitMs(150);
    const placeBefore = positions.at(-1) ?? 0;
    expect(placeBefore).toBeGreaterThan(0);
    slider.slideNext();
    await waitMs(32);
    expect(positions.at(-1) ?? 0).toBeGreaterThanOrEqual(placeBefore);
  });

  it('clamps at the end of a bounded slider', async () => {
    const slider = createSlider(buildRoot(5), { settle: 'spring', loop: false });
    slider.slideTo(3, { durationS: 0 });
    slider.slideNext();
    await waitMs(100);
    slider.slideNext();
    await waitMs(1300);
    expect(slider.state).toMatchObject({ index: 4, isAtEnd: true });
  });

  it('jumps under prefers-reduced-motion (AS-15)', () => {
    stubReducedMotion(true);
    const slider = createSlider(buildRoot(5), { settle: 'spring' });
    const motions: string[] = [];
    slider.on('move', ({ motion }) => motions.push(motion));
    slider.slideNext();
    expect(slider.state.index).toBe(1);
    expect(motions).toEqual(['idle']);
  });

  it('keeps a loop on the short way round', async () => {
    const slider = createSlider(buildRoot(10), { settle: 'spring' });
    slider.slidePrev();
    await waitMs(1300);
    expect(slider.state.index).toBe(9);
    expect(slider.state.offsets[0]).toBe(1);
  });
});
