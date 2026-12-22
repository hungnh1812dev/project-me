import { useEffect, useState } from 'react';

import type { Slider, SliderState } from '../engine';

export type SliderStateView = Pick<
  SliderState,
  'index' | 'count' | 'lastIndex' | 'isActive' | 'isAtStart' | 'isAtEnd'
>;

const EMPTY_STATE: SliderStateView = {
  index: 0,
  count: 0,
  lastIndex: 0,
  isActive: false,
  isAtStart: true,
  isAtEnd: true,
};

function readStateView(slider: Slider | undefined): SliderStateView {
  if (!slider) return EMPTY_STATE;
  const { index, count, lastIndex, isActive, isAtStart, isAtEnd } = slider.state;
  return { index, count, lastIndex, isActive, isAtStart, isAtEnd };
}

function isSameStateView(first: SliderStateView, second: SliderStateView): boolean {
  return (
    first.index === second.index &&
    first.count === second.count &&
    first.lastIndex === second.lastIndex &&
    first.isActive === second.isActive &&
    first.isAtStart === second.isAtStart &&
    first.isAtEnd === second.isAtEnd
  );
}

/** The state every control reads (AS-29); `undefined` gives the empty state. */
export function useSliderState(slider: Slider | undefined): SliderStateView {
  const [view, setView] = useState<SliderStateView>(() => readStateView(slider));

  useEffect(() => {
    const update = () => {
      const next = readStateView(slider);
      setView((current) => (isSameStateView(current, next) ? current : next));
    };
    update();
    if (!slider) return undefined;
    const unsubscribers = [
      slider.on('change', update),
      slider.on('activeChange', update),
      slider.on('resize', update),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [slider]);

  return view;
}
