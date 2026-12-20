import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSlider } from './Slider';
import { DRAG_THRESHOLD_PX, SLIDER_CLASS } from './Slider.constants';

const SLIDE_PX = 100;
const ROOT_PX = 300;

function buildRoot(slideCount: number): HTMLElement {
  const root = document.createElement('div');
  const track = document.createElement('div');
  for (let i = 0; i < slideCount; i += 1) {
    const slide = document.createElement('div');
    slide.innerHTML = '<a href="#target">link</a>';
    track.appendChild(slide);
  }
  root.appendChild(track);
  document.body.appendChild(root);
  return root;
}

function firePointer(target: EventTarget, type: string, clientX: number, clientY = 0): void {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY }));
}

/** Press on `target`, move along the axis, release and click: what a real pointer sends. */
function pressMoveAndClick(target: HTMLElement, moveByPx: number): MouseEvent {
  firePointer(target, 'pointerdown', 100);
  firePointer(window, 'pointermove', 100 + moveByPx);
  firePointer(window, 'pointerup', 100 + moveByPx);
  const click = new MouseEvent('click', { bubbles: true, cancelable: true });
  target.dispatchEvent(click);
  return click;
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn<(payload?: unknown) => void>();
      disconnect = vi.fn<(payload?: unknown) => void>();
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.parentElement === document.body ? ROOT_PX : SLIDE_PX;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.parentElement === document.body ? ROOT_PX : SLIDE_PX;
  });
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('click after a drag (AS-12)', () => {
  function setUp() {
    const root = buildRoot(5);
    const slider = createSlider(root, { loop: true });
    const link = root.querySelector('a');
    if (!link) throw new Error('the test slide has no link');
    const onLinkClick = vi.fn<(event: Event) => void>();
    link.addEventListener('click', onLinkClick);
    return { slider, link, onLinkClick };
  }

  it('stops the click after a drag past the threshold', () => {
    const { slider, link, onLinkClick } = setUp();
    const click = pressMoveAndClick(link, DRAG_THRESHOLD_PX + 4);
    expect(onLinkClick).not.toHaveBeenCalled();
    expect(click.defaultPrevented).toBe(true);
    slider.destroy();
  });

  it('lets a click through when the pointer stayed under the threshold', () => {
    const { slider, link, onLinkClick } = setUp();
    pressMoveAndClick(link, DRAG_THRESHOLD_PX - 3);
    expect(onLinkClick).toHaveBeenCalledTimes(1);
    slider.destroy();
  });

  it('lets a plain click through, and the next one after a stopped click', () => {
    const { slider, link, onLinkClick } = setUp();
    pressMoveAndClick(link, DRAG_THRESHOLD_PX + 4);
    pressMoveAndClick(link, 0);
    expect(onLinkClick).toHaveBeenCalledTimes(1);
    slider.destroy();
  });

  it('measures a vertical slider along the vertical axis', () => {
    const root = buildRoot(5);
    const slider = createSlider(root, { direction: 'vertical' });
    const link = root.querySelector('a');
    if (!link) throw new Error('the test slide has no link');
    const onLinkClick = vi.fn<(event: Event) => void>();
    link.addEventListener('click', onLinkClick);
    firePointer(link, 'pointerdown', 100, 100);
    firePointer(window, 'pointermove', 140, 100);
    firePointer(window, 'pointerup', 140, 100);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(onLinkClick).toHaveBeenCalledTimes(1);
    slider.destroy();
  });

  it('does not stop clicks when dragging is off', () => {
    const root = buildRoot(5);
    const slider = createSlider(root, { draggable: false });
    const link = root.querySelector('a');
    if (!link) throw new Error('the test slide has no link');
    const onLinkClick = vi.fn<(event: Event) => void>();
    link.addEventListener('click', onLinkClick);
    pressMoveAndClick(link, DRAG_THRESHOLD_PX + 20);
    expect(onLinkClick).toHaveBeenCalledTimes(1);
    slider.destroy();
  });

  it('stops watching the pointer after destroy', () => {
    const { slider, link, onLinkClick } = setUp();
    slider.destroy();
    pressMoveAndClick(link, DRAG_THRESHOLD_PX + 20);
    expect(onLinkClick).toHaveBeenCalledTimes(1);
  });
});

describe('setDraggable and the draggable option', () => {
  it('toggles the drag-off class', () => {
    const root = buildRoot(5);
    const slider = createSlider(root);
    expect(root.classList.contains(SLIDER_CLASS.dragOff)).toBe(false);
    slider.setDraggable(false);
    expect(root.classList.contains(SLIDER_CLASS.dragOff)).toBe(true);
    slider.setDraggable(true);
    expect(root.classList.contains(SLIDER_CLASS.dragOff)).toBe(false);
    slider.destroy();
  });

  it('starts with the class when the option is false and removes it on destroy', () => {
    const root = buildRoot(5);
    const slider = createSlider(root, { draggable: false });
    expect(root.classList.contains(SLIDER_CLASS.dragOff)).toBe(true);
    slider.destroy();
    expect(root.classList.contains(SLIDER_CLASS.dragOff)).toBe(false);
  });

  it('keeps an inactive slider from dragging', () => {
    const root = buildRoot(2);
    const slider = createSlider(root, { fillMarginPx: 400 });
    expect(slider.state.isActive).toBe(false);
    const link = root.querySelector('a');
    if (!link) throw new Error('the test slide has no link');
    const onLinkClick = vi.fn<(event: Event) => void>();
    link.addEventListener('click', onLinkClick);
    pressMoveAndClick(link, DRAG_THRESHOLD_PX + 20);
    expect(onLinkClick).toHaveBeenCalledTimes(1);
    slider.destroy();
  });

  it('ignores setDraggable after destroy', () => {
    const slider = createSlider(buildRoot(5));
    slider.destroy();
    expect(() => slider.setDraggable(false)).not.toThrow();
  });
});

function pressKey(target: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function focusFromKeyboard(root: HTMLElement): void {
  root.focus();
}

function focusFromPointer(root: HTMLElement): void {
  firePointer(root, 'pointerdown', 0);
  root.focus();
  firePointer(window, 'pointerup', 0);
}

/** Moves jump, so the test reads the new index at once. */
function stubReducedMotion(): void {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
}

describe('keys and keyboard focus (AS-14)', () => {
  beforeEach(stubReducedMotion);

  function setUp(options: Parameters<typeof createSlider>[1] = {}) {
    const root = buildRoot(5);
    const slider = createSlider(root, { loop: false, ...options });
    return { root, slider };
  }

  it('moves with ArrowRight and ArrowLeft after keyboard focus, and not with the vertical keys', () => {
    const { root, slider } = setUp({ initialIndex: 2 });
    focusFromKeyboard(root);
    expect(slider.state.isKeyboardFocused).toBe(true);
    expect(pressKey(root, 'ArrowRight').defaultPrevented).toBe(true);
    expect(slider.state.index).toBe(3);
    pressKey(root, 'ArrowLeft');
    pressKey(root, 'ArrowLeft');
    expect(slider.state.index).toBe(1);
    expect(pressKey(root, 'ArrowDown').defaultPrevented).toBe(false);
    expect(slider.state.index).toBe(1);
    slider.destroy();
  });

  it('uses ArrowDown and ArrowUp in a vertical slider', () => {
    const { root, slider } = setUp({ direction: 'vertical' });
    focusFromKeyboard(root);
    pressKey(root, 'ArrowDown');
    pressKey(root, 'ArrowDown');
    pressKey(root, 'ArrowUp');
    expect(slider.state.index).toBe(1);
    pressKey(root, 'ArrowRight');
    expect(slider.state.index).toBe(1);
    slider.destroy();
  });

  it('goes to the first and the last slide with Home and End', () => {
    const { root, slider } = setUp({ initialIndex: 2 });
    focusFromKeyboard(root);
    pressKey(root, 'End');
    expect(slider.state.index).toBe(slider.state.lastIndex);
    pressKey(root, 'Home');
    expect(slider.state.index).toBe(0);
    slider.destroy();
  });

  it('does nothing after pointer focus', () => {
    const { root, slider } = setUp();
    focusFromPointer(root);
    expect(slider.state.isKeyboardFocused).toBe(false);
    expect(pressKey(root, 'ArrowRight').defaultPrevented).toBe(false);
    expect(slider.state.index).toBe(0);
    slider.destroy();
  });

  it('fires keyboardFocusChange on focus and on leaving, not when focus moves inside', () => {
    const { root, slider } = setUp();
    const onChange = vi.fn<(payload: { isKeyboardFocused: boolean }) => void>();
    slider.on('keyboardFocusChange', onChange);
    focusFromKeyboard(root);
    const link = root.querySelector('a');
    link?.focus();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith({ isKeyboardFocused: true });
    link?.blur();
    expect(onChange).toHaveBeenLastCalledWith({ isKeyboardFocused: false });
    expect(slider.state.isKeyboardFocused).toBe(false);
    slider.destroy();
  });

  it('does nothing with keyboard: false, with modifier keys, or while inactive', () => {
    const off = setUp({ keyboard: false });
    focusFromKeyboard(off.root);
    pressKey(off.root, 'ArrowRight');
    expect(off.slider.state.index).toBe(0);
    off.slider.destroy();

    const modified = setUp();
    focusFromKeyboard(modified.root);
    pressKey(modified.root, 'ArrowRight', { ctrlKey: true });
    expect(modified.slider.state.index).toBe(0);
    modified.slider.destroy();

    const inactive = setUp({ fillMarginPx: 400 });
    focusFromKeyboard(inactive.root);
    expect(pressKey(inactive.root, 'ArrowRight').defaultPrevented).toBe(false);
    inactive.slider.destroy();
  });

  it('jumps with no animation under reduced motion', () => {
    const { root, slider } = setUp();
    focusFromKeyboard(root);
    pressKey(root, 'ArrowRight');
    expect(slider.state.index).toBe(1);
    expect(slider.state.offsets[1]).toBe(0);
    slider.destroy();
  });

  it('removes its listeners on destroy', () => {
    const { root, slider } = setUp();
    focusFromKeyboard(root);
    slider.destroy();
    expect(pressKey(root, 'ArrowRight').defaultPrevented).toBe(false);
  });
});

describe('wheel (AS-13)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubReducedMotion();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function wheel(root: HTMLElement, deltaX: number, deltaY: number): WheelEvent {
    const event = new WheelEvent('wheel', { deltaX, deltaY, bubbles: true, cancelable: true });
    root.dispatchEvent(event);
    return event;
  }

  function setUp(options: Parameters<typeof createSlider>[1] = {}) {
    const root = buildRoot(5);
    const slider = createSlider(root, { loop: false, ...options });
    return { root, slider };
  }

  it('moves one slide per gesture and cancels the page scroll along the axis', () => {
    const { root, slider } = setUp();
    expect(wheel(root, 30, 4).defaultPrevented).toBe(true);
    vi.advanceTimersByTime(20);
    wheel(root, 20, 0);
    vi.advanceTimersByTime(20);
    wheel(root, 10, 0);
    expect(slider.state.index).toBe(1);
    vi.advanceTimersByTime(100);
    wheel(root, 30, 0);
    expect(slider.state.index).toBe(2);
    vi.advanceTimersByTime(100);
    wheel(root, -30, 0);
    expect(slider.state.index).toBe(1);
    slider.destroy();
  });

  it('reads only the horizontal delta in a horizontal slider and leaves vertical scroll alone', () => {
    const { root, slider } = setUp();
    expect(wheel(root, 2, 40).defaultPrevented).toBe(false);
    expect(slider.state.index).toBe(0);
    slider.destroy();
  });

  it('reads only the vertical delta in a vertical slider and moves back on a negative delta', () => {
    const { root, slider } = setUp({ direction: 'vertical', initialIndex: 2 });
    expect(wheel(root, 40, 2).defaultPrevented).toBe(false);
    expect(wheel(root, 0, -40).defaultPrevented).toBe(true);
    expect(slider.state.index).toBe(1);
    slider.destroy();
  });

  it('does nothing with wheel: false, while inactive, or after destroy', () => {
    const off = setUp({ wheel: false });
    expect(wheel(off.root, 40, 0).defaultPrevented).toBe(false);
    off.slider.destroy();

    const inactive = setUp({ fillMarginPx: 400 });
    expect(wheel(inactive.root, 40, 0).defaultPrevented).toBe(false);
    inactive.slider.destroy();

    const gone = setUp();
    gone.slider.destroy();
    expect(wheel(gone.root, 40, 0).defaultPrevented).toBe(false);
    expect(gone.slider.state.index).toBe(0);
  });
});
