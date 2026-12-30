'use client';

import {
  REVEAL_DISTANCE_PX,
  RevealOnView,
  type RevealEngine,
  type RevealOnViewProps,
} from './RevealOnView';

type GsapLibrary = typeof import('gsap');

const DRAW_DURATION_S = 0.55;
const DRAW_STAGGER_S = 0.22;
const DRAW_EASE = 'power2.out';

const GSAP_ENGINE: RevealEngine<GsapLibrary> = {
  load: () => import('gsap'),
  play: ({ gsap }, targets) =>
    new Promise<void>((resolve) => {
      gsap.fromTo(
        targets,
        { opacity: 0, y: REVEAL_DISTANCE_PX },
        {
          opacity: 1,
          y: 0,
          duration: DRAW_DURATION_S,
          ease: DRAW_EASE,
          stagger: DRAW_STAGGER_S,
          onComplete: () => resolve(),
        },
      );
    }),
};

/** The steps of a list or a diagram (its direct children) building in order, once, as they scroll into view. */
export function DrawSteps(props: RevealOnViewProps) {
  return <RevealOnView {...props} targetsAre="children" engine={GSAP_ENGINE} />;
}
