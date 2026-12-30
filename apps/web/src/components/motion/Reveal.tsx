'use client';

import {
  REVEAL_DISTANCE_PX,
  RevealOnView,
  type RevealEngine,
  type RevealOnViewProps,
} from './RevealOnView';

type MotionLibrary = typeof import('motion');

const REVEAL_DURATION_S = 0.6;
const REVEAL_STAGGER_S = 0.09;
const REVEAL_EASE = [0.22, 1, 0.36, 1] as const;

const MOTION_ENGINE: RevealEngine<MotionLibrary> = {
  load: () => import('motion'),
  play: async ({ animate, stagger }, targets) => {
    await animate(
      targets,
      { opacity: [0, 1], y: [REVEAL_DISTANCE_PX, 0] },
      { duration: REVEAL_DURATION_S, ease: REVEAL_EASE, delay: stagger(REVEAL_STAGGER_S) },
    );
  },
};

/** One text or card that fades in and rises once as it scrolls into view; it is the element `as` names. */
export function Reveal(props: RevealOnViewProps) {
  return <RevealOnView {...props} targetsAre="self" engine={MOTION_ENGINE} />;
}

/** Neighbours (the direct children) that rise one shortly after another as they scroll into view. */
export function RevealGroup(props: RevealOnViewProps) {
  return <RevealOnView {...props} targetsAre="children" engine={MOTION_ENGINE} />;
}
