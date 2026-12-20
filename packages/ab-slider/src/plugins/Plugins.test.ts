import { gsap } from 'gsap';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSlider, SLIDER_CLASS, type Slider, type SliderPlugin } from '../engine';
import * as publicApi from '../index';
import { CoverflowPlugin } from './CoverflowPlugin';
import { FocusPlugin } from './FocusPlugin';
import { createSlideStyle } from './SlideStyle';
import { SpringPlugin } from './SpringPlugin';
import { StackPlugin } from './StackPlugin';
import { TopCardPlugin } from './TopCardPlugin';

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

function tweenOf(slider: Slider, slideIndex: number): gsap.core.Tween {
  const tween = gsap.getTweensOf(contentOf(slider, slideIndex))[0];
  if (!tween) throw new Error(`slide ${slideIndex} has no tween`);
  return tween;
}

describe('SpringPlugin', () => {
  it('takes slideTo over: the engine starts no move and the index changes at once', () => {
    const slider = createSlider(buildRoot(7), { plugins: [new SpringPlugin()] });
    const motions: string[] = [];
    slider.on('move', ({ motion }) => motions.push(motion));
    slider.slideTo(3);
    expect(slider.state.index).toBe(3);
    expect(motions).not.toContain('moving');
    expect(gsap.getTweensOf(contentOf(slider, 3)).length).toBe(1);
  });

  it('starts each slide after the one before it, from the leading edge of the move (B11)', () => {
    const slider = createSlider(buildRoot(7), { plugins: [new SpringPlugin({ delay: 0.2 })] });
    slider.slideTo(1);
    const forward = [0, 1, 2, 3].map((slideIndex) => tweenOf(slider, slideIndex).startTime());
    expect(forward[0]).toBeLessThan(forward[1] ?? 0);
    expect(forward[1]).toBeLessThan(forward[2] ?? 0);
    slider.destroy();
    const back = createSlider(buildRoot(7), { plugins: [new SpringPlugin({ delay: 0.2 })] });
    back.slideTo(6);
    expect(tweenOf(back, 1).startTime()).toBeLessThan(tweenOf(back, 0).startTime());
    expect(tweenOf(back, 0).startTime()).toBeLessThan(tweenOf(back, 6).startTime());
  });

  it('honours durationS and moves along yPercent when vertical', () => {
    const slider = createSlider(buildRoot(7), {
      direction: 'vertical',
      plugins: [new SpringPlugin({ durationS: 2 })],
    });
    slider.slideTo(1);
    const tween = tweenOf(slider, 1);
    expect(tween.duration()).toBe(2);
    expect(tween.vars).toHaveProperty('yPercent', 0);
    expect(Number(gsap.getProperty(contentOf(slider, 1), 'yPercent'))).toBe(100);
  });

  it('moves one slide per drag, in both directions', () => {
    const plugin = new SpringPlugin();
    const slider = createSlider(buildRoot(7), { plugins: [plugin] });
    plugin.dragStart(slider, { position: 0, velocity: 0 });
    expect(plugin.drag()).toBe(true);
    expect(plugin.release(slider, { position: 2.7, velocity: 0 })).toBe(true);
    expect(slider.state.index).toBe(1);
    plugin.dragStart(slider, { position: 1, velocity: 0 });
    plugin.release(slider, { position: 0.3, velocity: 0 });
    expect(slider.state.index).toBe(0);
  });

  it('jumps without tweens when the duration is 0, and leaves no tween after destroy', () => {
    const slider = createSlider(buildRoot(7), { plugins: [new SpringPlugin()] });
    slider.slideTo(2, { durationS: 0 });
    expect(gsap.getTweensOf(contentOf(slider, 1)).length).toBe(0);
    slider.slideTo(3);
    slider.slideTo(4);
    expect(gsap.getTweensOf(contentOf(slider, 1)).length).toBe(1);
    slider.destroy();
    expect(gsap.getTweensOf(contentOf(slider, 1)).length).toBe(0);
    expect(contentOf(slider, 1).style.transform).toBe('');
  });
});

function opacityOf(slider: Slider, slideIndex: number): number {
  return Number(gsap.getProperty(contentOf(slider, slideIndex), 'opacity'));
}

describe('StackPlugin', () => {
  it('does nothing with align center, warns once and keeps the align (AS-20, B13)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const slider = createSlider(buildRoot(7), { align: 'center', plugins: [new StackPlugin()] });
    slider.slideNext({ durationS: 0 });
    slider.refresh();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('align');
    expect(slider.settings.align).toBe('center');
    expect(slider.root.classList.contains(SLIDER_CLASS.threeD)).toBe(false);
    expect(Number(gsap.getProperty(contentOf(slider, 1), 'z'))).toBe(0);
  });

  it('stacks cards behind the selected one with depth and fade, hiding past maxStack', () => {
    const slider = createSlider(buildRoot(9), {
      align: 'start',
      loop: false,
      plugins: [new StackPlugin({ maxStack: 3 })],
    });
    expect(Number(gsap.getProperty(contentOf(slider, 1), 'z'))).toBe(-150);
    expect(opacityOf(slider, 1)).toBeCloseTo(0.85);
    expect(opacityOf(slider, 2)).toBeCloseTo(0.7);
    expect(opacityOf(slider, 3)).toBe(0);
    expect(slider.root.classList.contains(SLIDER_CLASS.threeD)).toBe(true);
  });

  it('keeps its own maxStack on each slider (B9)', () => {
    const small = createSlider(buildRoot(9), {
      align: 'start',
      loop: false,
      plugins: [new StackPlugin({ maxStack: 2 })],
    });
    const large = createSlider(buildRoot(9), {
      align: 'start',
      loop: false,
      plugins: [new StackPlugin({ maxStack: 6 })],
    });
    expect(opacityOf(small, 2)).toBe(0);
    expect(opacityOf(large, 2)).toBeGreaterThan(0);
  });

  it('draws the leaving card with the top card options', () => {
    const slider = createSlider(buildRoot(9), {
      align: 'start',
      loop: false,
      plugins: [new StackPlugin({ topRotateZ: 20, topProgress: 0.5 })],
    });
    slider.slideTo(1, { durationS: 0 });
    expect(slider.state.offsets[0]).toBe(-1);
    expect(opacityOf(slider, 0)).toBe(0);
  });

  it('works vertically', () => {
    const slider = createSlider(buildRoot(9), {
      align: 'end',
      direction: 'vertical',
      loop: false,
      plugins: [new StackPlugin()],
    });
    slider.slideTo(8, { durationS: 0 });
    expect(Number(gsap.getProperty(contentOf(slider, 7), 'z'))).toBe(-150);
    expect(Number(gsap.getProperty(contentOf(slider, 7), 'yPercent'))).toBeCloseTo(50);
  });
});

describe('TopCardPlugin', () => {
  it('is exported from the package entry (B10)', () => {
    expect(publicApi.TopCardPlugin).toBe(TopCardPlugin);
    expect(typeof publicApi.drawTopCard).toBe('function');
  });

  it('moves and fades only the top card, the next waits under it', () => {
    const slider = createSlider(buildRoot(9), {
      plugins: [new TopCardPlugin({ topStretchX: 0.4, topRotateZ: 10 })],
    });
    expect(opacityOf(slider, 0)).toBe(1);
    expect(Number(gsap.getProperty(contentOf(slider, 0), 'rotationZ'))).toBe(0);
    expect(Number(gsap.getProperty(contentOf(slider, 1), 'z'))).toBe(-1);
    expect(Number(gsap.getProperty(contentOf(slider, 2), 'z'))).toBe(-2);
    expect(Number(gsap.getProperty(contentOf(slider, 1), 'xPercent'))).toBeCloseTo(-100);
  });

  it('draws vertically on the y axis', () => {
    const slider = createSlider(buildRoot(9), {
      direction: 'vertical',
      plugins: [new TopCardPlugin()],
    });
    expect(Number(gsap.getProperty(contentOf(slider, 1), 'yPercent'))).toBeCloseTo(-100);
  });
});

const PLUGIN_FACTORIES: Record<string, () => SliderPlugin> = {
  Coverflow: () => new CoverflowPlugin(),
  Focus: () => new FocusPlugin(),
  Spring: () => new SpringPlugin(),
  Stack: () => new StackPlugin(),
  TopCard: () => new TopCardPlugin(),
};

describe.each(Object.entries(PLUGIN_FACTORIES))('%s plugin lifecycle', (_name, makePlugin) => {
  it('leaves slider.settings unchanged through create, update and destroy', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const withoutPlugin = createSlider(buildRoot(9), { align: 'start', loop: false });
    const before = structuredClone(withoutPlugin.settings);
    withoutPlugin.destroy();
    const slider = createSlider(buildRoot(9), {
      align: 'start',
      loop: false,
      plugins: [makePlugin()],
    });
    expect(slider.settings).toEqual(before);
    slider.slideTo(2, { durationS: 0 });
    slider.refresh();
    slider.destroy();
    expect(slider.settings).toEqual(before);
  });

  it('creates no tween on a frame update and clears its styles on destroy', () => {
    const slider = createSlider(buildRoot(9), {
      align: 'start',
      loop: false,
      plugins: [makePlugin()],
    });
    const tweenCount = gsap.globalTimeline.getChildren().length;
    slider.slideTo(2, { durationS: 0 });
    slider.slideTo(3, { durationS: 0 });
    expect(gsap.globalTimeline.getChildren().length).toBe(tweenCount);
    slider.destroy();
    for (const slide of slider.slides) {
      const content = slide.firstElementChild;
      if (!(content instanceof HTMLElement)) throw new Error('slide has no content');
      expect(content.style.transform).toBe('');
      expect(content.style.opacity).toBe('');
      expect(content.getAttribute('style') ?? '').not.toContain('--ab-');
    }
    expect(gsap.globalTimeline.getChildren().length).toBeLessThanOrEqual(tweenCount);
  });
});

describe('slide style setters', () => {
  it('draws rotation and scale together with x and z', () => {
    const target = document.createElement('div');
    document.body.append(target);
    const style = createSlideStyle(target, 'horizontal', '--w');
    style.shiftPx(-60);
    style.z(-250);
    style.rotate(35);
    style.scale(0.85);
    expect(target.style.transform).toContain('rotateY(35deg)');
    expect(target.style.transform).toContain('scale(0.85, 0.85)');
    style.rotateZ(12);
    expect(target.style.transform).toContain('rotate(12deg)');
  });
});
