import { gsap } from 'gsap';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSlider, SLIDER_CLASS, type Slider } from '../engine';
import { CoverflowPlugin } from './CoverflowPlugin';
import { FocusPlugin } from './FocusPlugin';

const SLIDE_PX = 100;
const ROOT_PX = 500;

class FakeResizeObserver {
  observe = vi.fn<(payload?: unknown) => void>();
  disconnect = vi.fn<(payload?: unknown) => void>();
}

function buildRoot(slideCount: number): HTMLElement {
  const root = document.createElement('div');
  const track = document.createElement('div');
  for (let i = 0; i < slideCount; i += 1) {
    const slide = document.createElement('div');
    slide.appendChild(document.createElement('div'));
    track.appendChild(slide);
  }
  root.appendChild(track);
  document.body.appendChild(root);
  return root;
}

function contentOf(slider: Slider, slideIndex: number): HTMLElement {
  const content = slider.slides[slideIndex]?.firstElementChild;
  if (!(content instanceof HTMLElement)) throw new Error('slide has no content');
  return content;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.parentElement === null || this.parentElement === document.body ? ROOT_PX : SLIDE_PX;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.parentElement === null || this.parentElement === document.body ? ROOT_PX : SLIDE_PX;
  });
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CoverflowPlugin', () => {
  it('keeps its own options on each slider (criterion 13, B9)', () => {
    const deep = createSlider(buildRoot(5), {
      align: 'center',
      plugins: [new CoverflowPlugin({ depth: 300 })],
    });
    const shallow = createSlider(buildRoot(5), {
      align: 'center',
      plugins: [new CoverflowPlugin({ depth: 100 })],
    });
    expect(String(gsap.getProperty(contentOf(deep, 1), 'z'))).toBe('-300');
    expect(String(gsap.getProperty(contentOf(shallow, 1), 'z'))).toBe('-100');
  });

  it('draws by offset with the AS-22 defaults and sets the weight', () => {
    const slider = createSlider(buildRoot(5), {
      align: 'center',
      plugins: [new CoverflowPlugin()],
    });
    const next = contentOf(slider, 1);
    expect(Number(gsap.getProperty(next, 'z'))).toBe(-200);
    expect(Number(gsap.getProperty(next, 'x'))).toBe(-50);
    expect(next.style.getPropertyValue('--ab-coverflow-weight')).toBe('0');
    expect(contentOf(slider, 0).style.getPropertyValue('--ab-coverflow-weight')).toBe('1');
    expect(slider.root.classList.contains(SLIDER_CLASS.threeD)).toBe(true);
  });

  it('works along the vertical axis and takes % lengths of the slide', () => {
    const root = buildRoot(5);
    const slider = createSlider(root, {
      align: 'center',
      direction: 'vertical',
      plugins: [new CoverflowPlugin({ stretchX: '10%', stretchY: 20, rotate: 30, depth: '50%' })],
    });
    const next = contentOf(slider, 1);
    expect(Number(gsap.getProperty(next, 'yPercent'))).toBe(-10);
    expect(Number(gsap.getProperty(next, 'x'))).toBe(20);
    expect(Number(gsap.getProperty(next, 'z'))).toBe(-50);
    expect(Number(gsap.getProperty(next, 'rotationX'))).toBe(30);
  });

  it('creates no tween on a frame update and removes its styles on destroy', () => {
    const slider = createSlider(buildRoot(5), {
      align: 'center',
      plugins: [new CoverflowPlugin()],
    });
    const tweenCount = gsap.globalTimeline.getChildren().length;
    slider.slideTo(2, { durationS: 0 });
    slider.slideTo(3, { durationS: 0 });
    expect(gsap.globalTimeline.getChildren().length).toBe(tweenCount);
    slider.destroy();
    const content = contentOf(slider, 1);
    expect(content.style.transform).toBe('');
    expect(content.style.getPropertyValue('--ab-coverflow-weight')).toBe('');
    expect(slider.root.classList.contains(SLIDER_CLASS.threeD)).toBe(false);
  });
});

describe('FocusPlugin', () => {
  it('scales slides by offset and sets the weight (AS-23)', () => {
    const slider = createSlider(buildRoot(7), {
      align: 'center',
      plugins: [new FocusPlugin({ threshold: 2 })],
    });
    expect(Number(gsap.getProperty(contentOf(slider, 0), 'scale'))).toBe(1);
    expect(Number(gsap.getProperty(contentOf(slider, 1), 'scale'))).toBeCloseTo(0.94);
    expect(Number(gsap.getProperty(contentOf(slider, 3), 'scale'))).toBeCloseTo(0.8);
    expect(contentOf(slider, 0).style.getPropertyValue('--ab-focus-weight')).toBe('1');
    expect(contentOf(slider, 1).style.getPropertyValue('--ab-focus-weight')).toBe('0.7');
  });

  it('keeps its own options per slider (B9)', () => {
    const small = createSlider(buildRoot(7), { plugins: [new FocusPlugin({ scale: 0.5 })] });
    const large = createSlider(buildRoot(7), { plugins: [new FocusPlugin({ scale: 0.9 })] });
    expect(Number(gsap.getProperty(contentOf(small, 1), 'scale'))).toBeCloseTo(0.5);
    expect(Number(gsap.getProperty(contentOf(large, 1), 'scale'))).toBeCloseTo(0.9);
  });

  it('resets its styles when the slider is inactive, and on destroy', () => {
    let slideLengthPx = SLIDE_PX;
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.parentElement === null || this.parentElement === document.body
        ? ROOT_PX
        : slideLengthPx;
    });
    const slider = createSlider(buildRoot(7), { plugins: [new FocusPlugin()] });
    const content = contentOf(slider, 1);
    expect(Number(gsap.getProperty(content, 'scale'))).toBeCloseTo(0.8);
    slideLengthPx = 10;
    slider.refresh();
    expect(slider.state.isActive).toBe(false);
    expect(content.style.transform).toBe('');
    expect(content.style.getPropertyValue('--ab-focus-weight')).toBe('');
    slideLengthPx = SLIDE_PX;
    slider.refresh();
    expect(content.style.getPropertyValue('--ab-focus-weight')).toBe('0');
    slider.destroy();
    expect(content.style.transform).toBe('');
    expect(content.style.getPropertyValue('--ab-focus-weight')).toBe('');
  });
});
