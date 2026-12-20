import { useState } from 'react';

import {
  AutoplayIndicator,
  SliderCounter,
  SliderDots,
  SliderProgressRings,
  useAutoplay,
} from '../src/controls';
import type { Slider } from '../src/engine';
import { AbSlider } from '../src/react';

export const CONTROL_SECTION_LINKS = [
  { id: 'controls-autoplay', title: 'Autoplay and indicator, two sliders' },
  { id: 'controls-dots-counter', title: 'Dots and counter, loop and bounded' },
  { id: 'controls-rings', title: 'Progress rings, each pause option' },
  { id: 'controls-vertical', title: 'Vertical slider with controls' },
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

const RINGS_INTERVAL_S = 4;
const RINGS_RESUME_DELAY_MS = 2000;

interface RingsSliderProps {
  title: string;
  fillTwice?: boolean;
  pauseOnHover?: boolean;
  pauseOnPress?: boolean;
  withContent?: boolean;
}

function RingsSlider({
  title,
  fillTwice = false,
  pauseOnHover = false,
  pauseOnPress = false,
  withContent = false,
}: RingsSliderProps) {
  const [slider, setSlider] = useState<Slider>();
  const [isPaused, setIsPaused] = useState(false);
  return (
    <div>
      <h3>{title}</h3>
      <div className="pg-box" style={{ ['--ab-slider-slide-size' as string]: SLIDE_SIZE }}>
        <AbSlider label={title} options={{ loop: true }} onReady={setSlider}>
          {Array.from({ length: SLIDE_COUNT }, (_, at) => (
            <div key={at} className="pg-slide">{`${title} ${at + 1}`}</div>
          ))}
        </AbSlider>
      </div>
      <div className="pg-controls">
        <SliderProgressRings
          slider={slider}
          intervalS={RINGS_INTERVAL_S}
          resumeDelayMs={RINGS_RESUME_DELAY_MS}
          fillTwice={fillTwice}
          paused={isPaused}
          pauseOnHover={pauseOnHover}
          pauseOnPress={pauseOnPress}
          renderRingContent={
            withContent
              ? (index, radius) => (
                  <text x={radius} y={radius} textAnchor="middle" dominantBaseline="central">
                    {String.fromCharCode(65 + index)}
                  </text>
                )
              : undefined
          }
        />
        <button type="button" onClick={() => setIsPaused((current) => !current)}>
          {isPaused ? 'Resume rings' : 'Pause rings'}
        </button>
      </div>
    </div>
  );
}

function RingsSection() {
  return (
    <section className="pg-section" id="controls-rings">
      <h2>Progress rings, each pause option</h2>
      <p className="pg-note">
        The selected ring fills over {RINGS_INTERVAL_S} s, then the slider moves next. After a pause
        cause ends, rings wait {RINGS_RESUME_DELAY_MS / 1000} s before running again.
      </p>
      <RingsSlider title="Default" />
      <RingsSlider title="Pause on hover" pauseOnHover />
      <RingsSlider title="Pause on press" pauseOnPress />
      <RingsSlider title="Fill twice, custom content" fillTwice withContent />
    </section>
  );
}

const VERTICAL_TITLE = 'Vertical slider with controls';

function VerticalControlsSection() {
  const [slider, setSlider] = useState<Slider>();
  return (
    <section className="pg-section" id="controls-vertical">
      <h2>{VERTICAL_TITLE}</h2>
      <p className="pg-note">
        Drag, wheel, ArrowUp and ArrowDown, Home and End move the slides along the vertical axis;
        dots, counter and rings follow the same slider.
      </p>
      <div className="pg-box pg-vertical">
        <AbSlider
          label={VERTICAL_TITLE}
          options={{ loop: false, direction: 'vertical' }}
          onReady={setSlider}
        >
          {Array.from({ length: SLIDE_COUNT }, (_, at) => (
            <div key={at} className="pg-slide">{`Vertical ${at + 1}`}</div>
          ))}
        </AbSlider>
      </div>
      <div className="pg-controls">
        <SliderDots slider={slider} />
        <SliderCounter slider={slider} arrowStyle="chevron" />
        <SliderProgressRings slider={slider} intervalS={RINGS_INTERVAL_S} paused />
      </div>
    </section>
  );
}

export function ControlSections() {
  return (
    <>
      <AutoplaySection />
      <RingsSection />
      <VerticalControlsSection />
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
