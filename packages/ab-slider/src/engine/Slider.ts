import { createDrag, type Drag, type SliderDragEvent } from './Drag';
import { createKeyInput, type KeyInput } from './KeyInput';
import {
  createLayout,
  type Layout,
  type Measurement,
  type SliderAlign,
  type SliderDirection,
} from './Layout';
import { createMotion, prefersReducedMotion, type MotionState } from './Motion';
import {
  clampIndex,
  endPositionFor,
  indexAtPosition,
  lastIndexFor,
  shortestLoopStep,
  slideOffset,
  wrapIndex,
  type MoveMode,
} from './Position.rules';
import {
  DEFAULT_LABELS,
  DEFAULT_OPTIONS,
  DEFAULT_SLIDE_DURATION_S,
  RESIZE_DEBOUNCE_MS,
  type Labels,
  type SLIDER_SETTLES,
} from './Slider.constants';
import { createWheelInput, type WheelInput } from './WheelInput';

export type { Labels, MotionState, SliderAlign, SliderDirection, SliderDragEvent };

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
  /** `ease` (default) tweens with `snapEase`; `spring` settles from the present place and speed without overshoot. */
  settle?: (typeof SLIDER_SETTLES)[number];
  plugins?: SliderPlugin[];
  labels?: Partial<Labels>;
}

/** `loop` and `fillEdges` together are rejected by the type (AS-9). */
type EdgeOptions = { loop?: true; fillEdges?: false } | { loop: false; fillEdges?: boolean };

export type SliderOptions = CommonOptions & EdgeOptions;

export interface SlideToOptions {
  durationS?: number;
}

/** The resolved options a plugin may read (AS-20); it never changes them. */
export interface SliderSettings {
  readonly align: SliderAlign;
  readonly direction: SliderDirection;
  /** True only when the slider really loops (`loop` without `fillEdges`). */
  readonly isLoop: boolean;
  /** The words in use: the defaults with the caller's own on top. */
  readonly labels: Labels;
}

export interface Slider {
  readonly root: HTMLElement;
  readonly settings: SliderSettings;
  readonly track: HTMLElement;
  readonly slides: readonly HTMLElement[];
  readonly state: SliderState;
  on<Name extends SliderEventName>(name: Name, listener: SliderListener<Name>): () => void;
  off<Name extends SliderEventName>(name: Name, listener: SliderListener<Name>): void;
  slideTo(index: number, options?: SlideToOptions): void;
  slideNext(options?: SlideToOptions): void;
  slidePrev(options?: SlideToOptions): void;
  setDraggable(isDraggable: boolean): void;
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
  let isDraggable = settings.draggable;
  let isDestroyed = false;
  const motion = createMotion(handleFrame);
  const drag: Drag = createDrag({
    dragArea: settings.dragArea ?? root,
    direction: settings.direction,
    mode,
    throwResistance: settings.throwResistance,
    settle: settings.settle,
    maxThrowSlides: settings.maxThrowSlides,
    motion,
    measure: () => ({
      slideLengthPx: measurement.slideLengthPx,
      slidesInView: measurement.slidesInView,
      count: layout.slides.length,
    }),
    hooks: {
      dragStart: (event) => plugins.forEach((plugin) => plugin.dragStart?.(slider, event)),
      drag: (event) => plugins.some((plugin) => plugin.drag?.(slider, event) === true),
      release: (event) => plugins.some((plugin) => plugin.release?.(slider, event) === true),
      snapTo: (position) => plugins.some((plugin) => plugin.snapTo?.(slider, position) === true),
    },
  });
  const keyInput: KeyInput = createKeyInput({
    root,
    direction: settings.direction,
    areKeysEnabled: settings.keyboard,
    isActive: () => isActive,
    onPrevious: () => slider.slidePrev(),
    onNext: () => slider.slideNext(),
    onFirst: () => slider.slideTo(0),
    onLast: () => slider.slideTo(lastIndex),
    onKeyboardFocusChange: (isKeyboardFocused) =>
      emit('keyboardFocusChange', { isKeyboardFocused }),
  });
  const wheelInput: WheelInput | undefined = settings.wheel
    ? createWheelInput({
        root,
        direction: settings.direction,
        gapMs: settings.wheelGapMs,
        isActive: () => isActive,
        onGesture: (step) => slider.slideTo(index + step),
      })
    : undefined;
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
    if (isActive) return layout.offsets(measurement, motion.position, isLoop);
    return layout.slides.map((_, slideIndex) =>
      slideOffset(slideIndex, motion.position, layout.slides.length, isLoop),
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
    get settings() {
      return Object.freeze({
        align: settings.align,
        direction: settings.direction,
        isLoop,
        labels,
      });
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
        isKeyboardFocused: keyInput.isKeyboardFocused,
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
    slideTo(target, slideOptions) {
      goToIndex(target, slideOptions);
    },
    slideNext(slideOptions) {
      goToIndex(indexBeingSettled() + 1, slideOptions, pendingPosition());
    },
    slidePrev(slideOptions) {
      goToIndex(indexBeingSettled() - 1, slideOptions, pendingPosition());
    },
    setDraggable(next) {
      if (isDestroyed) return;
      isDraggable = next;
      syncDrag();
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
      drag.destroy();
      keyInput.destroy();
      wheelInput?.destroy();
      motion.kill();
      plugins.forEach((plugin) => plugin.destroy?.(slider));
      layout.restore();
      listeners.clear();
    },
  };

  function syncDrag(): void {
    drag.setEnabled(isDraggable && isActive);
    layout.setDragOffClass(!isDraggable);
  }

  function isAtStart(): boolean {
    return !isLoop && index === 0;
  }

  function isAtEnd(): boolean {
    return !isLoop && index === lastIndex;
  }

  /** Where a running spring move ends, so quick `slideNext` calls add up (the `ease` settle keeps the old rule). */
  function pendingPosition(): number | undefined {
    return settings.settle === 'spring' && motion.isMoving ? motion.targetPosition : undefined;
  }

  function indexBeingSettled(): number {
    const pending = pendingPosition();
    return pending === undefined ? index : Math.round(pending);
  }

  /** Where the track rests for a selected index; with loop it is the shortest way round from `fromPosition`. */
  function targetPositionOf(next: number, fromPosition: number): number {
    if (isLoop) {
      return fromPosition + shortestLoopStep(fromPosition, next, layout.slides.length);
    }
    return positionOf(next);
  }

  function goToIndex(
    target: number,
    { durationS = DEFAULT_SLIDE_DURATION_S }: SlideToOptions = {},
    fromPosition = motion.position,
  ): void {
    if (isDestroyed || !isActive) return;
    const next = isLoop ? wrapIndex(target, layout.slides.length) : clampIndex(target, lastIndex);
    if (plugins.some((plugin) => plugin.slideTo?.(slider, next, durationS) === true)) return;
    const targetPosition = targetPositionOf(next, fromPosition);
    if (plugins.some((plugin) => plugin.snapTo?.(slider, targetPosition) === true)) return;
    if (targetPosition === motion.position) return;
    if (durationS <= 0) motion.jumpTo(targetPosition);
    else if (settings.settle === 'spring') motion.springTo(targetPosition);
    else if (prefersReducedMotion()) motion.jumpTo(targetPosition);
    else motion.moveTo(targetPosition, { durationS, ease: settings.snapEase });
  }

  /** Maps the position to the slides, the state and the edge classes, then fires `change` (FLOW step 4). */
  function renderFrame(): void {
    const previousIndex = index;
    index = indexAtPosition(motion.position, layout.slides.length, measurement.slidesInView, mode);
    layout.place(measurement, { position: motion.position, isActive, isLoop });
    layout.markSelected(index);
    layout.setEdgeClasses(isActive && isAtStart(), isActive && isAtEnd());
    if (index !== previousIndex) emit('change', { index, previousIndex });
    plugins.forEach((plugin) => plugin.update?.(slider));
  }

  function handleFrame(motionState: MotionState): void {
    if (isDestroyed) return;
    if (motionState === 'idle' && isLoop) {
      motion.setPosition(wrapIndex(motion.position, layout.slides.length));
    }
    renderFrame();
    emit('move', { motion: motionState });
  }

  function measureAndPlace(): void {
    const wasActive = isActive;
    measurement = layout.measure();
    isActive = measurement.isFilled;
    lastIndex = lastIndexFor(layout.slides.length, measurement.slidesInView, mode);
    index = clampIndex(index, lastIndex);
    motion.stop();
    drag.stop();
    motion.setPosition(positionOf(index));
    layout.setInactiveClass(!isActive);
    syncDrag();
    renderFrame();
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
