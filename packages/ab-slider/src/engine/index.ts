export {
  DEFAULT_LABELS,
  DEFAULT_OPTIONS,
  DRAG_THRESHOLD_PX,
  RESIZE_DEBOUNCE_MS,
  SLIDER_ALIGNS,
  SLIDER_CLASS,
  SLIDER_DIRECTIONS,
  SLIDER_SETTLES,
} from './Slider.constants';
export { createSlider } from './Slider';
export { shortestLoopStep, wrapIndex } from './Position.rules';
export { fillLabel } from './Layout';
export { prefersReducedMotion } from './Motion';
export type {
  Labels,
  MotionState,
  SlideToOptions,
  Slider,
  SliderAlign,
  SliderDirection,
  SliderDragEvent,
  SliderEventMap,
  SliderEventName,
  SliderListener,
  SliderOptions,
  SliderPlugin,
  SliderSettings,
  SliderState,
} from './Slider';
