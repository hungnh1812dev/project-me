import {
  createLayout,
  type Layout,
  type Measurement,
  type SliderAlign,
  type SliderDirection,
} from './Layout';
import {
  clampIndex,
  endPositionFor,
  lastIndexFor,
  slideOffset,
  wrapIndex,
  type MoveMode,
} from './Position.rules';
import {
  DEFAULT_LABELS,
  DEFAULT_OPTIONS,
  RESIZE_DEBOUNCE_MS,
  type Labels,
} from './Slider.constants';

export type { Labels, SliderAlign, SliderDirection };

export type MotionState = 'dragging' | 'moving' | 'idle';

/** What a slider reports about itself (AS-16); a new frozen snapshot on every read. */
export interface SliderState {
  readonly index: number;
  readonly count: number;
  readonly lastIndex: number;
  readonly isActive: boolean;
  readonly isAtStart: boolean;
  readonly isAtEnd: boolean;
  readonly isKeyboardFocused: boolean;
  /** Per slide: signed distance from the selected position, in slides, two decimals. */
  readonly offsets: readonly number[];
}

export interface SliderEventMap {
  change: { index: number; previousIndex: number };
  move: { motion: MotionState };
  activeChange: { isActive: boolean };
  resize: { isActive: boolean };
  keyboardFocusChange: { isKeyboardFocused: boolean };
}

export type SliderEventName = keyof SliderEventMap;
export type SliderListener<Name extends SliderEventName> = (payload: SliderEventMap[Name]) => void;

export interface SliderDragEvent {
  /** Position in slides the pointer has dragged the track to. */
  position: number;
  /** Speed in slides per second; positive moves toward later slides. */
  velocity: number;
}

/** Hooks of AS-20. `drag`, `release`, `slideTo` and `snapTo` return `true` to take that movement over. */
export interface SliderPlugin {
  setup?(slider: Slider): void;
  afterSetup?(slider: Slider): void;
  update?(slider: Slider): void;
  resize?(slider: Slider): void;
  dragStart?(slider: Slider, event: SliderDragEvent): void;
  drag?(slider: Slider, event: SliderDragEvent): boolean | void;
  release?(slider: Slider, event: SliderDragEvent): boolean | void;
  slideTo?(slider: Slider, index: number, durationS: number): boolean | void;
  snapTo?(slider: Slider, position: number): boolean | void;
  destroy?(slider: Slider): void;
}

interface CommonOptions {
  /** Slide selected at start; a value outside `0..count-1` is clamped. */
  initialIndex?: number;
  align?: SliderAlign;
  direction?: SliderDirection;
  draggable?: boolean;
  /** Element that starts a drag; the root by default. */
  dragArea?: HTMLElement;
  wheel?: boolean;
  wheelGapMs?: number;
  keyboard?: boolean;
  fillMarginPx?: number;
  throwResistance?: number;
  maxThrowSlides?: number;
  snapEase?: string;
  plugins?: SliderPlugin[];
  labels?: Partial<Labels>;
}

/** `loop` and `fillEdges` together are rejected by the type (AS-9). */
type EdgeOptions = { loop?: true; fillEdges?: false } | { loop: false; fillEdges?: boolean };

export type SliderOptions = CommonOptions & EdgeOptions;

export interface SlideToOptions {
  durationS?: number;
}

export interface Slider {
  readonly root: HTMLElement;
  readonly track: HTMLElement;
  readonly slides: readonly HTMLElement[];
  readonly state: SliderState;
  on<Name extends SliderEventName>(name: Name, listener: SliderListener<Name>): () => void;
  off<Name extends SliderEventName>(name: Name, listener: SliderListener<Name>): void;
  slideTo(index: number, options?: SlideToOptions): void;
  refresh(): void;
  destroy(): void;
}

function withoutUndefined<Value extends object>(value: Value): Partial<Value> {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as Partial<Value>;
}

function moveModeOf(loop: boolean, fillEdges: boolean): MoveMode {
  if (loop) return 'loop';
  return fillEdges ? 'fillEdges' : 'bounded';
}

export function createSlider(root: HTMLElement, options: SliderOptions = {}): Slider {
  const settings = { ...DEFAULT_OPTIONS, ...withoutUndefined(options) };
  const labels: Labels = { ...DEFAULT_LABELS, ...withoutUndefined(options.labels ?? {}) };
  const plugins = settings.plugins ?? [];
  const isLoopRequested = settings.loop && settings.fillEdges;
  if (isLoopRequested) {
    console.warn('ab-slider: `loop` and `fillEdges` cannot be used together; using bounded mode.');
  }
  const isLoop = settings.loop && !settings.fillEdges;
  const mode = moveModeOf(isLoop, settings.fillEdges && !settings.loop);

  const listeners = new Map<SliderEventName, Set<(payload: never) => void>>();
  let layout: Layout = openLayout();
  let measurement: Measurement = layout.measure();
  let index = clampIndex(settings.initialIndex, layout.slides.length - 1);
  let lastIndex = layout.slides.length - 1;
  let isActive = true;
  const isKeyboardFocused = false;
  let isDestroyed = false;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let resizeObserver: ResizeObserver | undefined;

  function openLayout(): Layout {
    return createLayout(root, {
      direction: settings.direction,
      align: settings.align,
      fillMarginPx: settings.fillMarginPx,
      labels,
    });
  }

  function emit<Name extends SliderEventName>(name: Name, payload: SliderEventMap[Name]): void {
    listeners.get(name)?.forEach((listener) => listener(payload as never));
  }

  function readOffsets(): number[] {
    const position = positionOf(index);
    return layout.slides.map((_, slideIndex) =>
      slideOffset(slideIndex, position, layout.slides.length, isLoop),
    );
  }

  function positionOf(selectedIndex: number): number {
    if (mode !== 'fillEdges') return selectedIndex;
    return Math.min(
      selectedIndex,
      endPositionFor(layout.slides.length, measurement.slidesInView, mode),
    );
  }

  const slider: Slider = {
    get root() {
      return root;
    },
    get track() {
      return layout.track;
    },
    get slides() {
      return layout.slides;
    },
    get state() {
      return Object.freeze({
        index,
        count: layout.slides.length,
        lastIndex,
        isActive,
        isAtStart: isAtStart(),
        isAtEnd: isAtEnd(),
        isKeyboardFocused,
        offsets: Object.freeze(readOffsets()),
      });
    },
    on(name, listener) {
      const set = listeners.get(name) ?? new Set();
      set.add(listener);
      listeners.set(name, set);
      return () => slider.off(name, listener);
    },
    off(name, listener) {
      listeners.get(name)?.delete(listener);
    },
    slideTo(target) {
      if (isDestroyed || !isActive) return;
      const next = isLoop ? wrapIndex(target, layout.slides.length) : clampIndex(target, lastIndex);
      selectIndex(next);
    },
    refresh() {
      if (isDestroyed) return;
      const selectedSlide = layout.slides[index];
      layout.restore();
      layout = openLayout();
      const keptIndex = selectedSlide ? layout.slides.indexOf(selectedSlide) : -1;
      index = keptIndex >= 0 ? keptIndex : clampIndex(index, layout.slides.length - 1);
      measureAndPlace();
    },
    destroy() {
      if (isDestroyed) return;
      isDestroyed = true;
      clearTimeout(resizeTimer);
      resizeTimer = undefined;
      resizeObserver?.disconnect();
      plugins.forEach((plugin) => plugin.destroy?.(slider));
      layout.restore();
      listeners.clear();
    },
  };

  function isAtStart(): boolean {
    return !isLoop && index === 0;
  }

  function isAtEnd(): boolean {
    return !isLoop && index === lastIndex;
  }

  /** Placeholder movement: jumps, no animation. SL-4 replaces it with the move timeline. */
  function selectIndex(next: number): void {
    if (next === index) return;
    const previousIndex = index;
    index = next;
    placeSelected();
    emit('change', { index, previousIndex });
  }

  function placeSelected(): void {
    layout.place(measurement, { position: positionOf(index), isActive, isLoop });
    layout.markSelected(index);
    layout.setEdgeClasses(isActive && isAtStart(), isActive && isAtEnd());
    plugins.forEach((plugin) => plugin.update?.(slider));
  }

  function measureAndPlace(): void {
    const wasActive = isActive;
    measurement = layout.measure();
    isActive = measurement.isFilled;
    lastIndex = lastIndexFor(layout.slides.length, measurement.slidesInView, mode);
    index = clampIndex(index, lastIndex);
    layout.setInactiveClass(!isActive);
    placeSelected();
    if (wasActive !== isActive) emit('activeChange', { isActive });
    emit('resize', { isActive });
    plugins.forEach((plugin) => plugin.resize?.(slider));
  }

  function scheduleMeasure(): void {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resizeTimer = undefined;
      if (!isDestroyed) measureAndPlace();
    }, RESIZE_DEBOUNCE_MS);
  }

  function watchRootLength(): void {
    if (typeof ResizeObserver === 'undefined') return;
    let watchedLengthPx = layout.rootLengthPx;
    resizeObserver = new ResizeObserver(() => {
      const lengthPx = layout.rootLengthPx;
      if (lengthPx === watchedLengthPx) return;
      watchedLengthPx = lengthPx;
      scheduleMeasure();
    });
    resizeObserver.observe(root);
  }

  plugins.forEach((plugin) => plugin.setup?.(slider));
  measureAndPlace();
  watchRootLength();
  plugins.forEach((plugin) => plugin.afterSetup?.(slider));
  return slider;
}
