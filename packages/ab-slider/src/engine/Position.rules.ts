/**
 * Pure position rules (AS-7, AS-10, AS-11, AS-12, AS-16). Positions are in slides:
 * 2 means the third slide sits at the selected position. No DOM, no GSAP.
 */

const OFFSET_DECIMALS = 100;

export type MoveMode = 'loop' | 'bounded' | 'fillEdges';

export function wrapIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return ((index % count) + count) % count;
}

export function clampIndex(index: number, lastIndex: number): number {
  return Math.min(Math.max(index, 0), Math.max(lastIndex, 0));
}

/** Signed number of slides to move from `from` to `to`; a tie goes forward. */
export function shortestLoopStep(from: number, to: number, count: number): number {
  if (count <= 1) return 0;
  const forward = wrapIndex(to - from, count);
  return forward <= count / 2 ? forward : forward - count;
}

/** Last selectable index. `fillEdges` stops where the last slide meets the end. */
export function lastIndexFor(count: number, slidesInView: number, mode: MoveMode): number {
  if (count <= 0) return 0;
  if (mode !== 'fillEdges') return count - 1;
  return clampIndex(Math.ceil(count - slidesInView), count - 1);
}

/** Furthest position the track may rest at; with `fillEdges` it can lie between two slides. */
export function endPositionFor(count: number, slidesInView: number, mode: MoveMode): number {
  if (mode !== 'fillEdges') return Math.max(count - 1, 0);
  return Math.max(count - slidesInView, 0);
}

/** Selected index for a position; with `fillEdges` the end position selects `lastIndex`. */
export function indexAtPosition(
  position: number,
  count: number,
  slidesInView: number,
  mode: MoveMode,
): number {
  if (mode === 'loop') return wrapIndex(Math.round(position), count);
  const lastIndex = lastIndexFor(count, slidesInView, mode);
  if (position >= endPositionFor(count, slidesInView, mode)) return lastIndex;
  return clampIndex(Math.round(position), lastIndex);
}

export interface SnapInput {
  /** Position the release would reach without snapping. */
  position: number;
  /** Position where the drag started; the throw is measured from it. */
  startPosition: number;
  count: number;
  slidesInView: number;
  mode: MoveMode;
  maxThrowSlides?: number | undefined;
}

/** Position the track settles at after a release (AS-12). */
export function snapTarget(input: SnapInput): number {
  const { position, startPosition, count, slidesInView, mode, maxThrowSlides } = input;
  const capped = capThrow(position, startPosition, maxThrowSlides);
  if (mode === 'loop') return Math.round(capped);
  const lastIndex = lastIndexFor(count, slidesInView, mode);
  const nearest = clampIndex(Math.round(capped), lastIndex);
  const endPosition = endPositionFor(count, slidesInView, mode);
  return nearest >= lastIndex ? Math.min(endPosition, Math.max(capped, nearest)) : nearest;
}

function capThrow(position: number, startPosition: number, maxThrowSlides?: number): number {
  if (maxThrowSlides === undefined) return position;
  const travel = position - startPosition;
  return startPosition + Math.min(Math.max(travel, -maxThrowSlides), maxThrowSlides);
}

/** Signed distance of a slide from the selected position, in slides, two decimals (AS-16). */
export function slideOffset(
  slideIndex: number,
  position: number,
  count: number,
  loop: boolean,
): number {
  const signed = loop ? shortestLoopStep(position, slideIndex, count) : slideIndex - position;
  return Math.round(signed * OFFSET_DECIMALS) / OFFSET_DECIMALS;
}

export interface LoopSlideInput {
  slideIndex: number;
  position: number;
  count: number;
  rootLengthPx: number;
  slideLengthPx: number;
  /** Where the selected slide starts at its `align` place. */
  selectedShiftPx: number;
}

/**
 * Start of the loop window (AS-43): one track long, so the slide starts, one slide apart, always
 * cover `[firstStart, firstStart + track)` with `firstStart` in `[start, start + slide)`. With a
 * track at least root + slide that range lies in `[root - track, 0]`: no strip at either edge;
 * a shorter track splits the uncovered length evenly between the edges.
 */
export function loopWindowStartPx(
  rootLengthPx: number,
  trackLengthPx: number,
  slideLengthPx: number,
): number {
  return (rootLengthPx - trackLengthPx - slideLengthPx) / 2;
}

/** Placed start of a loop slide: its distance from the selected slot, shifted by whole tracks into the window. */
export function loopSlideStartPx(input: LoopSlideInput): number {
  const { slideIndex, position, count, rootLengthPx, slideLengthPx, selectedShiftPx } = input;
  const trackLengthPx = slideLengthPx * count;
  const windowStartPx = loopWindowStartPx(rootLengthPx, trackLengthPx, slideLengthPx);
  const unwrappedPx = selectedShiftPx + (slideIndex - position) * slideLengthPx;
  const wrapped = (unwrappedPx - windowStartPx) % trackLengthPx;
  return windowStartPx + (wrapped < 0 ? wrapped + trackLengthPx : wrapped);
}

/** Placed distance of a loop slide from the selected slot, in slides, two decimals (AS-16, AS-43). */
export function loopSlideOffset(input: LoopSlideInput): number {
  const slides = (loopSlideStartPx(input) - input.selectedShiftPx) / input.slideLengthPx;
  return Math.round(slides * OFFSET_DECIMALS) / OFFSET_DECIMALS;
}

export interface FillInput {
  slidesLengthPx: number;
  rootLengthPx: number;
  fillMarginPx: number;
}

/** AS-7: the slider is active when the slides cover the root plus the margin. */
export function isFilled({ slidesLengthPx, rootLengthPx, fillMarginPx }: FillInput): boolean {
  return slidesLengthPx >= rootLengthPx + fillMarginPx;
}
