import { useEffect, useRef, type ReactNode } from 'react';

import {
  DEFAULT_LABELS,
  fillLabel,
  prefersReducedMotion,
  type Labels,
  type Slider,
} from '../engine';
import { useSliderState } from '../react';
import {
  createAutoplayTimer,
  DEFAULT_AUTOPLAY_INTERVAL_S,
  DEFAULT_RESUME_DELAY_MS,
  secondsToIntervalMs,
} from './Autoplay.rules';

const DEFAULT_RING_RADIUS = 20;
const DEFAULT_RING_STROKE_WIDTH = 3;
const NUMBER_FONT_SCALE = 0.8;

export interface SliderProgressRingsProps {
  slider: Slider | undefined;
  /** Outer radius of a ring in px. */
  radius?: number;
  strokeWidth?: number;
  intervalS?: number;
  /** Fills, then empties in the same time, then moves next (old `playTwice`). */
  fillTwice?: boolean;
  paused?: boolean;
  pauseOnHover?: boolean;
  pauseOnPress?: boolean;
  resumeDelayMs?: number;
  /** Draws the inside of a ring as SVG nodes; replaces the default number. */
  renderRingContent?:
    ((index: number, radius: number, innerRadius: number) => ReactNode) | undefined;
  labels?: Partial<Pick<Labels, 'goToSlide'>>;
  className?: string;
}

/** One ring per position; the selected one fills over `intervalS` on the shared autoplay timer, then the slider moves next (AS-32). Under reduced motion they only show and choose the position (AS-15). */
export function SliderProgressRings({
  slider,
  radius = DEFAULT_RING_RADIUS,
  strokeWidth = DEFAULT_RING_STROKE_WIDTH,
  intervalS = DEFAULT_AUTOPLAY_INTERVAL_S,
  fillTwice = false,
  paused = false,
  pauseOnHover = false,
  pauseOnPress = false,
  resumeDelayMs = DEFAULT_RESUME_DELAY_MS,
  renderRingContent,
  labels,
  className,
}: SliderProgressRingsProps) {
  const { index, lastIndex, count, isActive } = useSliderState(slider);
  const selectedProgressRef = useRef<SVGCircleElement | null>(null);
  const isPausedRef = useRef(paused);
  const syncRef = useRef<() => void>(() => {});
  const innerRadius = radius - strokeWidth;
  const ringRadius = radius - strokeWidth / 2;
  const circumference = 2 * Math.PI * ringRadius;
  const intervalMs = secondsToIntervalMs(intervalS);

  useEffect(() => {
    isPausedRef.current = paused;
    syncRef.current();
  }, [paused]);

  useEffect(() => {
    if (!slider) return undefined;
    let isHovered = false;
    let isPressed = false;
    let isSecondHalf = false;
    let resumeHandle: ReturnType<typeof setTimeout> | undefined;
    let frameHandle = 0;

    const timer = createAutoplayTimer({
      intervalMs,
      onTick: () => {
        if (fillTwice && !isSecondHalf) {
          isSecondHalf = true;
          return;
        }
        isSecondHalf = false;
        slider.slideNext();
      },
    });

    const isEndReached = () => !slider.settings.isLoop && slider.state.isAtEnd;
    const isHeld = () =>
      isPausedRef.current ||
      prefersReducedMotion() ||
      document.hidden ||
      !slider.state.isActive ||
      (pauseOnHover && isHovered) ||
      (pauseOnPress && isPressed);
    const clearResume = () => {
      if (resumeHandle !== undefined) clearTimeout(resumeHandle);
      resumeHandle = undefined;
    };
    const sync = () => {
      if (isEndReached()) {
        clearResume();
        timer.stop();
        return;
      }
      timer.start();
      if (isHeld()) {
        clearResume();
        timer.pause();
      } else if (timer.status === 'paused' && resumeHandle === undefined) {
        resumeHandle = setTimeout(() => {
          resumeHandle = undefined;
          if (!isHeld()) timer.resume();
        }, resumeDelayMs);
      }
    };
    syncRef.current = sync;

    const draw = () => {
      const progress = timer.elapsedFraction();
      const shown = fillTwice && isSecondHalf ? 1 - progress : progress;
      selectedProgressRef.current?.setAttribute(
        'stroke-dashoffset',
        String(circumference * (1 - shown)),
      );
      frameHandle = requestAnimationFrame(draw);
    };

    const handleChange = () => {
      isSecondHalf = false;
      timer.restart();
      sync();
    };
    const setHovered = (value: boolean) => () => {
      isHovered = value;
      sync();
    };
    const setPressed = (value: boolean) => () => {
      isPressed = value;
      sync();
    };
    const handleEnter = setHovered(true);
    const handleLeave = setHovered(false);
    const handlePress = setPressed(true);
    const handleRelease = setPressed(false);

    const { root } = slider;
    const unsubscribers = [
      slider.on('change', handleChange),
      slider.on('activeChange', sync),
      slider.on('resize', sync),
    ];
    document.addEventListener('visibilitychange', sync);
    root.addEventListener('mouseenter', handleEnter);
    root.addEventListener('mouseleave', handleLeave);
    root.addEventListener('pointerdown', handlePress);
    window.addEventListener('pointerup', handleRelease);
    window.addEventListener('pointercancel', handleRelease);
    sync();
    frameHandle = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frameHandle);
      clearResume();
      timer.stop();
      syncRef.current = () => {};
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      document.removeEventListener('visibilitychange', sync);
      root.removeEventListener('mouseenter', handleEnter);
      root.removeEventListener('mouseleave', handleLeave);
      root.removeEventListener('pointerdown', handlePress);
      window.removeEventListener('pointerup', handleRelease);
      window.removeEventListener('pointercancel', handleRelease);
    };
  }, [slider, intervalMs, fillTwice, pauseOnHover, pauseOnPress, resumeDelayMs, circumference]);

  if (!slider || !isActive || count === 0) return null;
  const goToSlide = labels?.goToSlide ?? DEFAULT_LABELS.goToSlide;
  const diameter = radius * 2;
  return (
    <div className={className ?? 'ab-slider-rings'}>
      {Array.from({ length: lastIndex + 1 }, (_, position) => {
        const isSelected = position === index;
        return (
          <button
            key={position}
            type="button"
            className="ab-slider-rings__ring"
            aria-label={fillLabel(goToSlide, { n: position + 1, count: lastIndex + 1 })}
            aria-current={isSelected ? 'true' : undefined}
            onClick={() => slider.slideTo(position)}
          >
            <svg
              width={diameter}
              height={diameter}
              viewBox={`0 0 ${diameter} ${diameter}`}
              aria-hidden="true"
            >
              <circle
                className="ab-slider-rings__track"
                cx={radius}
                cy={radius}
                r={ringRadius}
                strokeWidth={strokeWidth}
                fill="none"
              />
              <circle
                ref={isSelected ? selectedProgressRef : undefined}
                className="ab-slider-rings__progress"
                cx={radius}
                cy={radius}
                r={ringRadius}
                strokeWidth={strokeWidth}
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={circumference}
                transform={`rotate(-90 ${radius} ${radius})`}
              />
              {renderRingContent ? (
                renderRingContent(position, radius, innerRadius)
              ) : (
                <text
                  className="ab-slider-rings__number"
                  x={radius}
                  y={radius}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={innerRadius * NUMBER_FONT_SCALE}
                >
                  {position + 1}
                </text>
              )}
            </svg>
          </button>
        );
      })}
    </div>
  );
}
