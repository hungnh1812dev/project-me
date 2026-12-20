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
