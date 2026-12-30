/** Class names the engine writes (AS-41); the stylesheet and the controls read the same names. */
export const SLIDER_CLASS = {
  root: 'ab-slider',
  track: 'ab-slider__track',
  slide: 'ab-slider__slide',
  column: 'ab-slider__column',
  inactive: 'ab-slider--inactive',
  dragOff: 'ab-slider--drag-off',
  atStart: 'ab-slider--at-start',
  atEnd: 'ab-slider--at-end',
  threeD: 'ab-slider--3d',
  vertical: 'ab-slider--vertical',
} as const;

/** Length of a `slideTo` move when the caller gives no `durationS` (AS-11). */
export const DEFAULT_SLIDE_DURATION_S = 1;

/** Pointer movement that turns a press into a drag (AS-12). */
export const DRAG_THRESHOLD_PX = 8;

/** Draggable settings of the reference feel (reference `GsapSlider`): how much the pointer lags, and how hard the ends resist. */
export const DRAG_RESISTANCE = 0.2;
export const EDGE_RESISTANCE = 0.65;

/** Shortest and longest time of a release throw, so a slow release still settles smoothly. */
export const THROW_DURATION_S = { min: 0.3, max: 1.5 } as const;

/**
 * The `spring` settle (ABM-4): a critically damped spring, so a move never overshoots.
 * `omega` is its stiffness in rad/s; it is at rest by `maxS`; a release looks `throwProjectionS`
 * ahead at its speed and settles at most `maxThrowSlides` from where the drag began.
 */
export const SPRING = {
  omega: 9,
  maxS: 1.2,
  restSlides: 0.0005,
  restSlidesPerS: 0.01,
  throwProjectionS: 0.18,
  maxThrowSlides: 1,
} as const;

/** Quiet time after the last resize event before the slider measures again. */
export const RESIZE_DEBOUNCE_MS = 200;

export const SLIDER_ALIGNS = ['start', 'center', 'end'] as const;
export const SLIDER_SETTLES = ['ease', 'spring'] as const;
export const SLIDER_DIRECTIONS = ['horizontal', 'vertical'] as const;

/** Option defaults of AS-9; `maxThrowSlides`, `dragArea` and `plugins` defaults are set by the engine. */
export const DEFAULT_OPTIONS = {
  initialIndex: 0,
  loop: true,
  fillEdges: false,
  align: 'start',
  direction: 'horizontal',
  draggable: true,
  wheel: true,
  wheelGapMs: 40,
  keyboard: true,
  fillMarginPx: 80,
  /** Deceleration in px/s² of the release throw: the reference feel (150 px/s²). */
  throwResistance: 150,
  snapEase: 'power2.out',
  settle: 'ease',
} as const;

/** English defaults of every visible or accessible text (AS-36, AS-42). */
export const DEFAULT_LABELS = {
  slider: 'carousel',
  slide: 'slide',
  slideOf: '{n} of {count}',
  goToSlide: 'Go to slide {n}',
  previous: 'Previous slide',
  next: 'Next slide',
  play: 'Play',
  pause: 'Pause',
  gallery: 'Image gallery',
  showImage: 'Show image {n} of {count}',
  previousImage: 'Previous image',
  nextImage: 'Next image',
} as const;

export type Labels = { [Key in keyof typeof DEFAULT_LABELS]: string };

/** Attributes the engine writes; each one is put back to its first value on destroy (AS-19). */
export const SAVED_ATTRIBUTES = [
  'style',
  'role',
  'tabindex',
  'aria-roledescription',
  'aria-label',
  'aria-current',
] as const;
