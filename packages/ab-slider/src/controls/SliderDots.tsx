import { DEFAULT_LABELS, fillLabel, type Labels, type Slider } from '../engine';
import { useSliderState } from '../react';

export interface SliderDotsProps {
  slider: Slider | undefined;
  labels?: Partial<Pick<Labels, 'goToSlide'>>;
  className?: string;
}

/** One button per position; the current one has `aria-current`; hidden while the slider is inactive (AS-30). */
export function SliderDots({ slider, labels, className }: SliderDotsProps) {
  const { index, count, lastIndex, isActive } = useSliderState(slider);
  if (!slider || !isActive || count === 0) return null;
  const goToSlide = labels?.goToSlide ?? DEFAULT_LABELS.goToSlide;
  return (
    <div className={className ?? 'ab-slider-dots'}>
      {Array.from({ length: lastIndex + 1 }, (_, position) => (
        <button
          key={position}
          type="button"
          className="ab-slider-dots__dot"
          aria-label={fillLabel(goToSlide, { n: position + 1, count: lastIndex + 1 })}
          aria-current={position === index ? 'true' : undefined}
          onClick={() => slider.slideTo(position)}
        />
      ))}
    </div>
  );
}
