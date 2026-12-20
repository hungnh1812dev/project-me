import { describe, expect, it } from 'vitest';

import {
  clampIndex,
  endPositionFor,
  indexAtPosition,
  isFilled,
  lastIndexFor,
  shortestLoopStep,
  slideOffset,
  snapTarget,
  wrapIndex,
} from './Position.rules';

describe('wrapIndex and clampIndex', () => {
  it('wraps at both ends', () => {
    expect(wrapIndex(5, 5)).toBe(0);
    expect(wrapIndex(-1, 5)).toBe(4);
    expect(wrapIndex(-6, 5)).toBe(4);
    expect(wrapIndex(7, 5)).toBe(2);
    expect(wrapIndex(3, 0)).toBe(0);
  });

  it('clamps at both ends', () => {
    expect(clampIndex(-1, 4)).toBe(0);
    expect(clampIndex(9, 4)).toBe(4);
    expect(clampIndex(2, 4)).toBe(2);
    expect(clampIndex(3, -1)).toBe(0);
  });
});

describe('shortestLoopStep', () => {
  it.each([
    [0, 1, 10, 1],
    [0, 9, 10, -1],
    [9, 0, 10, 1],
    [1, 8, 10, -3],
    [0, 5, 10, 5],
    [0, 1, 2, 1],
    [1, 0, 2, 1],
    [0, 2, 3, -1],
    [2, 0, 3, 1],
    [1, 0, 3, -1],
    [4, 4, 10, 0],
  ])('from %i to %i with %i slides is %i', (from, to, count, expected) => {
    expect(shortestLoopStep(from, to, count)).toBe(expected);
  });

  it('does not move with one slide', () => {
    expect(shortestLoopStep(0, 0, 1)).toBe(0);
  });
});

describe('lastIndexFor and endPositionFor', () => {
  it('is count - 1 for loop and bounded', () => {
    expect(lastIndexFor(5, 2.5, 'loop')).toBe(4);
    expect(lastIndexFor(5, 2.5, 'bounded')).toBe(4);
    expect(endPositionFor(5, 2.5, 'bounded')).toBe(4);
  });

  it('shrinks with fillEdges by the slides in view', () => {
    expect(lastIndexFor(5, 1, 'fillEdges')).toBe(4);
    expect(lastIndexFor(5, 2.5, 'fillEdges')).toBe(3);
    expect(lastIndexFor(5, 4, 'fillEdges')).toBe(1);
    expect(endPositionFor(5, 2.5, 'fillEdges')).toBe(2.5);
  });

  it('never goes below 0', () => {
    expect(lastIndexFor(3, 5, 'fillEdges')).toBe(0);
    expect(endPositionFor(3, 5, 'fillEdges')).toBe(0);
    expect(lastIndexFor(0, 1, 'bounded')).toBe(0);
  });
});

describe('snapTarget', () => {
  const base = { startPosition: 0, count: 5, slidesInView: 2.5 };

  it('rounds to the nearest slide in loop mode without clamping', () => {
    expect(snapTarget({ ...base, mode: 'loop', position: 3.4 })).toBe(3);
    expect(snapTarget({ ...base, mode: 'loop', position: 7.6 })).toBe(8);
    expect(snapTarget({ ...base, mode: 'loop', position: -2.6 })).toBe(-3);
  });

  it('clamps to the ends in bounded mode', () => {
    expect(snapTarget({ ...base, mode: 'bounded', position: -0.8 })).toBe(0);
    expect(snapTarget({ ...base, mode: 'bounded', position: 9 })).toBe(4);
    expect(snapTarget({ ...base, mode: 'bounded', position: 2.4 })).toBe(2);
  });

  it('lands on the edge position with fillEdges', () => {
    expect(snapTarget({ ...base, mode: 'fillEdges', position: 9 })).toBe(2.5);
    expect(snapTarget({ ...base, mode: 'fillEdges', position: 2.9 })).toBe(2.5);
    expect(snapTarget({ ...base, mode: 'fillEdges', position: 1.2 })).toBe(1);
    expect(snapTarget({ ...base, mode: 'fillEdges', position: -3 })).toBe(0);
  });

  it('caps the throw by maxThrowSlides both ways', () => {
    expect(snapTarget({ ...base, mode: 'loop', position: 9, maxThrowSlides: 2 })).toBe(2);
    expect(
      snapTarget({ ...base, mode: 'loop', startPosition: 6, position: -4, maxThrowSlides: 3 }),
    ).toBe(3);
    expect(snapTarget({ ...base, mode: 'loop', position: 1.4, maxThrowSlides: 3 })).toBe(1);
  });
});

describe('slideOffset', () => {
  it('is the plain distance in bounded mode', () => {
    expect(slideOffset(4, 1.5, 5, false)).toBe(2.5);
    expect(slideOffset(0, 1.5, 5, false)).toBe(-1.5);
  });

  it('crosses the loop seam by the short way', () => {
    expect(slideOffset(0, 4, 5, true)).toBe(1);
    expect(slideOffset(4, 0, 5, true)).toBe(-1);
    expect(slideOffset(3, 0, 5, true)).toBe(-2);
    expect(slideOffset(2, 0, 5, true)).toBe(2);
  });

  it('rounds to two decimals', () => {
    expect(slideOffset(1, 0.3333, 5, false)).toBe(0.67);
    expect(slideOffset(0, 4.666, 5, true)).toBe(0.33);
  });

  it('is 0 with one slide in a loop', () => {
    expect(slideOffset(0, 3.2, 1, true)).toBe(0);
  });
});

describe('isFilled', () => {
  it('is active at exactly the margin', () => {
    expect(isFilled({ slidesLengthPx: 580, rootLengthPx: 500, fillMarginPx: 80 })).toBe(true);
  });

  it('is inactive one pixel below the margin', () => {
    expect(isFilled({ slidesLengthPx: 579, rootLengthPx: 500, fillMarginPx: 80 })).toBe(false);
  });
});

describe('indexAtPosition', () => {
  it('rounds and wraps in loop mode', () => {
    expect(indexAtPosition(1.4, 5, 1, 'loop')).toBe(1);
    expect(indexAtPosition(4.6, 5, 1, 'loop')).toBe(0);
    expect(indexAtPosition(-0.6, 5, 1, 'loop')).toBe(4);
  });

  it('rounds and clamps when bounded', () => {
    expect(indexAtPosition(2.6, 5, 1, 'bounded')).toBe(3);
    expect(indexAtPosition(9, 5, 1, 'bounded')).toBe(4);
    expect(indexAtPosition(-2, 5, 1, 'bounded')).toBe(0);
  });

  it('selects lastIndex at the end position with fillEdges', () => {
    expect(indexAtPosition(2.31, 5, 2.7, 'fillEdges')).toBe(3);
    expect(indexAtPosition(1.2, 5, 2.7, 'fillEdges')).toBe(1);
  });
});
