import { useState } from 'react';

import { AutoplayIndicator, SliderCounter, SliderDots, useAutoplay } from '../src/controls';
import type { Slider } from '../src/engine';
import { AbSlider } from '../src/react';

export const CONTROL_SECTION_LINKS = [
  { id: 'controls-autoplay', title: 'Autoplay and indicator, two sliders' },
  { id: 'controls-dots-counter', title: 'Dots and counter, loop and bounded' },
];

const SLIDE_COUNT = 5;
const SLIDE_SIZE = '40%';
const AUTOPLAY_INTERVAL_S = 3;

function renderPlayPauseIcon(isPlaying: boolean) {
  return isPlaying ? 'Pause' : 'Play';
}

interface AutoplaySliderProps {
  title: string;
  isLoop: boolean;
  pauseOnHover?: boolean;
  pauseOnFocus?: boolean;
}

function AutoplaySlider({
  title,
  isLoop,
  pauseOnHover = false,
  pauseOnFocus = false,
}: AutoplaySliderProps) {
  const [slider, setSlider] = useState<Slider>();
  const autoplay = useAutoplay(slider, {
    intervalS: AUTOPLAY_INTERVAL_S,
    pauseOnHover,
    pauseOnFocus,
  });
  return (
    <div>
      <h3>{title}</h3>
      <div className="pg-box" style={{ ['--ab-slider-slide-size' as string]: SLIDE_SIZE }}>
        <AbSlider
          label={title}
          options={isLoop ? { loop: true } : { loop: false }}
          onReady={setSlider}
        >
          {Array.from({ length: SLIDE_COUNT }, (_, at) => (
            <div key={at} className="pg-slide">{`${title} ${at + 1}`}</div>
          ))}
        </AbSlider>
      </div>
      <div className="pg-controls">
        <AutoplayIndicator slider={slider} autoplay={autoplay} icon={renderPlayPauseIcon} />
      </div>
      <p className="pg-readout">autoplay {autoplay.isPlaying ? 'on' : 'off'}</p>
    </div>
  );
}

interface DotsCounterSliderProps {
  title: string;
  isLoop: boolean;
  arrowStyle: 'line' | 'chevron';
}

function DotsCounterSlider({ title, isLoop, arrowStyle }: DotsCounterSliderProps) {
  const [slider, setSlider] = useState<Slider>();
  return (
    <div>
      <h3>{title}</h3>
      <div className="pg-box" style={{ ['--ab-slider-slide-size' as string]: SLIDE_SIZE }}>
        <AbSlider
          label={title}
          options={isLoop ? { loop: true } : { loop: false }}
          onReady={setSlider}
        >
          {Array.from({ length: SLIDE_COUNT }, (_, at) => (
            <div key={at} className="pg-slide">{`${title} ${at + 1}`}</div>
          ))}
        </AbSlider>
      </div>
      <div className="pg-controls">
        <SliderDots slider={slider} />
        <SliderCounter slider={slider} arrowStyle={arrowStyle} />
      </div>
    </div>
  );
}

export function ControlSections() {
  return (
    <>
      <AutoplaySection />
      <section className="pg-section" id="controls-dots-counter">
        <h2>Dots and counter, loop and bounded</h2>
        <p className="pg-note">
          Dots go to a slide by click, Enter or Space. In the bounded slider the counter disables
          previous at the start and next at the end.
        </p>
        <DotsCounterSlider title="Loop, line arrows" isLoop arrowStyle="line" />
        <DotsCounterSlider title="Bounded, chevron arrows" isLoop={false} arrowStyle="chevron" />
      </section>
    </>
  );
}

function AutoplaySection() {
  return (
    <section className="pg-section" id="controls-autoplay">
      <h2>Autoplay and indicator, two sliders</h2>
      <p className="pg-note">
        Every {AUTOPLAY_INTERVAL_S} s the slider moves next; a manual change restarts the interval.
        Tab into a slider to show its indicator, Space toggles that slider only. The first loops and
        pauses on hover; the second is bounded, pauses on focus and stops at the last slide.
      </p>
      <AutoplaySlider title="Loop, pause on hover" isLoop pauseOnHover />
      <AutoplaySlider title="Bounded, pause on focus" isLoop={false} pauseOnFocus />
    </section>
  );
}
