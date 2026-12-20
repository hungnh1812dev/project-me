import {
  clampIndex,
  isFilled,
  loopSlideOffset,
  loopSlideStartPx,
  slideOffset,
} from './Position.rules';
import {
  SAVED_ATTRIBUTES,
  SLIDER_CLASS,
  type Labels,
  type SLIDER_ALIGNS,
  type SLIDER_DIRECTIONS,
} from './Slider.constants';

export type SliderAlign = (typeof SLIDER_ALIGNS)[number];
export type SliderDirection = (typeof SLIDER_DIRECTIONS)[number];

export interface LayoutConfig {
  direction: SliderDirection;
  align: SliderAlign;
  fillMarginPx: number;
  labels: Labels;
}

export interface Measurement {
  slideLengthPx: number;
  rootLengthPx: number;
  slidesInView: number;
  isFilled: boolean;
}

export interface Placement {
  /** Position of the selected slide, in slides (it may lie between two slides with `fillEdges`). */
  position: number;
  isActive: boolean;
  isLoop: boolean;
}

/** The slider's DOM: finds the parts (AS-5), writes roles, classes and styles, measures, and puts all back. */
export interface Layout {
  readonly track: HTMLElement;
  readonly slides: readonly HTMLElement[];
  readonly rootLengthPx: number;
  measure(): Measurement;
  setInactiveClass(isInactive: boolean): void;
  setDragOffClass(isDragOff: boolean): void;
  setEdgeClasses(isAtStart: boolean, isAtEnd: boolean): void;
  markSelected(index: number): void;
  place(measurement: Measurement, placement: Placement): void;
  /** Placed distance of each slide from the selected slot, in slides (AS-16, AS-43). */
  offsets(measurement: Measurement, position: number, isLoop: boolean): number[];
  restore(): void;
}

function findTrack(root: HTMLElement): HTMLElement {
  const children = Array.from(root.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement,
  );
  const track =
    children.find((child) => child.classList.contains(SLIDER_CLASS.track)) ?? children[0];
  if (!track) throw new Error('ab-slider: the root needs a track element as its first child');
  return track;
}

function lengthOf(element: HTMLElement, direction: SliderDirection): number {
  return direction === 'horizontal' ? element.offsetWidth : element.offsetHeight;
}

/** Fills `{name}` placeholders of a label template (AS-36). */
export function fillLabel(template: string, values: Record<string, number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

export function createLayout(root: HTMLElement, config: LayoutConfig): Layout {
  const { direction, align, fillMarginPx, labels } = config;
  const track = findTrack(root);
  const slides = Array.from(track.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement,
  );
  const firstAttributes = new Map<HTMLElement, Map<string, string | null>>();
  const addedClasses: Array<[HTMLElement, string]> = [];

  function remember(element: HTMLElement): void {
    if (firstAttributes.has(element)) return;
    firstAttributes.set(
      element,
      new Map(SAVED_ATTRIBUTES.map((name) => [name, element.getAttribute(name)])),
    );
  }

  function addClass(element: HTMLElement, className: string): void {
    if (element.classList.contains(className)) return;
    element.classList.add(className);
    addedClasses.push([element, className]);
  }

  function toggleClass(element: HTMLElement, className: string, isOn: boolean): void {
    if (isOn) addClass(element, className);
    else if (addedClasses.some(([item, name]) => item === element && name === className)) {
      element.classList.remove(className);
    }
  }

  [root, track, ...slides].forEach(remember);
  addClass(root, SLIDER_CLASS.root);
  addClass(track, SLIDER_CLASS.track);
  slides.forEach((slide) => addClass(slide, SLIDER_CLASS.slide));
  if (direction === 'vertical') addClass(root, SLIDER_CLASS.vertical);
  root.setAttribute('role', 'region');
  root.setAttribute('aria-roledescription', labels.slider);
  root.setAttribute('tabindex', '0');
  slides.forEach((slide, slideIndex) => {
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', labels.slide);
    slide.setAttribute(
      'aria-label',
      fillLabel(labels.slideOf, { n: slideIndex + 1, count: slides.length }),
    );
  });

  function alignShiftPx(containerPx: number, itemPx: number): number {
    if (align === 'center') return (containerPx - itemPx) / 2;
    if (align === 'end') return containerPx - itemPx;
    return 0;
  }

  return {
    track,
    slides,
    get rootLengthPx() {
      return lengthOf(root, direction);
    },
    measure() {
      const slideLengthPx = slides[0] ? lengthOf(slides[0], direction) : 0;
      const rootLengthPx = lengthOf(root, direction);
      return {
        slideLengthPx,
        rootLengthPx,
        slidesInView: slideLengthPx > 0 ? rootLengthPx / slideLengthPx : 1,
        isFilled: isFilled({
          slidesLengthPx: slideLengthPx * slides.length,
          rootLengthPx,
          fillMarginPx,
        }),
      };
    },
    setInactiveClass(isInactive) {
      toggleClass(root, SLIDER_CLASS.inactive, isInactive);
    },
    setDragOffClass(isDragOff) {
      toggleClass(root, SLIDER_CLASS.dragOff, isDragOff);
    },
    setEdgeClasses(isAtStart, isAtEnd) {
      toggleClass(root, SLIDER_CLASS.atStart, isAtStart);
      toggleClass(root, SLIDER_CLASS.atEnd, isAtEnd);
    },
    markSelected(index) {
      const selected = clampIndex(index, slides.length - 1);
      slides.forEach((slide, slideIndex) => {
        if (slideIndex === selected) slide.setAttribute('aria-current', 'true');
        else slide.removeAttribute('aria-current');
      });
    },
    place({ slideLengthPx, rootLengthPx }, { position, isActive, isLoop }) {
      const slidesLengthPx = slideLengthPx * slides.length;
      const inactiveShiftPx = alignShiftPx(rootLengthPx, slidesLengthPx);
      const selectedShiftPx = alignShiftPx(rootLengthPx, slideLengthPx);
      function activePx(slideIndex: number): number {
        if (!isLoop) {
          return (
            selectedShiftPx +
            slideOffset(slideIndex, position, slides.length, false) * slideLengthPx
          );
        }
        return loopSlideStartPx({
          slideIndex,
          position,
          count: slides.length,
          rootLengthPx,
          slideLengthPx,
          selectedShiftPx,
        });
      }
      slides.forEach((slide, slideIndex) => {
        const px = isActive ? activePx(slideIndex) : inactiveShiftPx + slideIndex * slideLengthPx;
        slide.style.transform =
          direction === 'horizontal' ? `translate3d(${px}px, 0, 0)` : `translate3d(0, ${px}px, 0)`;
      });
    },
    offsets({ slideLengthPx, rootLengthPx }, position, isLoop) {
      const selectedShiftPx = alignShiftPx(rootLengthPx, slideLengthPx);
      return slides.map((_, slideIndex) =>
        isLoop && slideLengthPx > 0
          ? loopSlideOffset({
              slideIndex,
              position,
              count: slides.length,
              rootLengthPx,
              slideLengthPx,
              selectedShiftPx,
            })
          : slideOffset(slideIndex, position, slides.length, false),
      );
    },
    restore() {
      addedClasses.forEach(([element, className]) => element.classList.remove(className));
      firstAttributes.forEach((attributes, element) => {
        attributes.forEach((value, name) => {
          if (value === null) element.removeAttribute(name);
          else element.setAttribute(name, value);
        });
        if (element.getAttribute('class') === '') element.removeAttribute('class');
      });
    },
  };
}
