import { useState } from 'react';

import type { Slider, SliderAlign } from '../src/engine';
import { AbSlider, useSliderState, type VirtualSlides } from '../src/react';

export const REACT_SECTION_LINKS = [
  { id: 'react-loop', title: 'React loop' },
  { id: 'react-bounded', title: 'React bounded, children and options' },
  { id: 'react-rows', title: 'React two rows' },
  { id: 'react-virtual', title: 'React virtual slides, 1000 items' },
];

const MIN_SLIDES = 2;
const START_SLIDES = 6;
const MAX_SLIDES = 12;
const ALIGNS: readonly SliderAlign[] = ['start', 'center', 'end'];
const SLIDE_SIZE = '40%';

function SlideBox({ id, label }: { id: string; label: string }) {
  return <div className="pg-slide">{`${label} ${id}`}</div>;
}

function Readout({ slider }: { slider: Slider | undefined }) {
  const state = useSliderState(slider);
  return (
    <p className="pg-readout">
      index {state.index} of {state.count} · active {String(state.isActive)} · start{' '}
      {String(state.isAtStart)} · end {String(state.isAtEnd)}
    </p>
  );
}

function ReactLoopSection() {
  const [slider, setSlider] = useState<Slider>();
  const [lastChange, setLastChange] = useState('none');
  return (
    <section className="pg-section" id="react-loop">
      <h2>React loop</h2>
      <p className="pg-note">AbSlider in loop mode; onChange reports each move.</p>
      <div className="pg-box" style={{ ['--ab-slider-slide-size' as string]: SLIDE_SIZE }}>
        <AbSlider
          label="React loop"
          options={{ loop: true }}
          onReady={setSlider}
          onChange={({ index, previousIndex }) => setLastChange(`${previousIndex} to ${index}`)}
        >
          {Array.from({ length: START_SLIDES }, (_, at) => (
            <SlideBox key={at} id={String(at + 1)} label="Slide" />
          ))}
        </AbSlider>
      </div>
      <Readout slider={slider} />
      <p className="pg-readout">last change: {lastChange}</p>
    </section>
  );
}

function ReactBoundedSection() {
  const [slider, setSlider] = useState<Slider>();
  const [count, setCount] = useState(START_SLIDES);
  const [align, setAlign] = useState<SliderAlign>('start');
  const [isEnabled, setIsEnabled] = useState(true);
  return (
    <section className="pg-section" id="react-bounded">
      <h2>React bounded, children and options</h2>
      <p className="pg-note">
        Add or remove a slide: the slider refreshes and keeps the selected slide. Change align: the
        slider is recreated and keeps the index. Turn it off: plain inactive list.
      </p>
      <div className="pg-box" style={{ ['--ab-slider-slide-size' as string]: SLIDE_SIZE }}>
        <AbSlider
          label="React bounded"
          options={{ loop: false, align }}
          enabled={isEnabled}
          onReady={setSlider}
        >
          {Array.from({ length: count }, (_, at) => (
            <SlideBox key={at} id={String(at + 1)} label="Slide" />
          ))}
        </AbSlider>
      </div>
      <Readout slider={isEnabled ? slider : undefined} />
      <div className="pg-controls">
        <button type="button" onClick={() => slider?.slidePrev()}>
          Previous
        </button>
        <button type="button" onClick={() => slider?.slideNext()}>
          Next
        </button>
        <button
          type="button"
          disabled={count >= MAX_SLIDES}
          onClick={() => setCount((current) => current + 1)}
        >
          Add slide
        </button>
        <button
          type="button"
          disabled={count <= MIN_SLIDES}
          onClick={() => setCount((current) => current - 1)}
        >
          Remove slide
        </button>
        {ALIGNS.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={align === item}
            onClick={() => setAlign(item)}
          >
            Align {item}
          </button>
        ))}
        <label>
          <input
            type="checkbox"
            checked={isEnabled}
            onChange={(event) => setIsEnabled(event.target.checked)}
          />{' '}
          enabled
        </label>
      </div>
    </section>
  );
}

function ReactRowsSection() {
  return (
    <section className="pg-section" id="react-rows">
      <h2>React two rows</h2>
      <p className="pg-note">rows 2: each slide holds two items stacked in a column.</p>
      <div className="pg-box" style={{ ['--ab-slider-slide-size' as string]: SLIDE_SIZE }}>
        <AbSlider label="React rows" rows={2} options={{ loop: false }}>
          {Array.from({ length: START_SLIDES * 2 }, (_, at) => (
            <SlideBox key={at} id={String(at + 1)} label="Item" />
          ))}
        </AbSlider>
      </div>
    </section>
  );
}

const VIRTUAL_ITEM_COUNT = 1000;
const VIRTUAL_JUMP_ITEM = 500;

function VirtualBox({ isLoop }: { isLoop: boolean }) {
  const [virtual, setVirtual] = useState<VirtualSlides>();
  const [itemIndex, setItemIndex] = useState(0);
  const modeName = isLoop ? 'loop' : 'bounded';
  return (
    <div>
      <h3>{modeName}</h3>
      <div className="pg-box" style={{ ['--ab-slider-slide-size' as string]: SLIDE_SIZE }}>
        <AbSlider
          label={`React virtual ${modeName}`}
          options={{ loop: isLoop }}
          itemCount={VIRTUAL_ITEM_COUNT}
          renderItem={(item) => <SlideBox id={String(item)} label="Item" />}
          onReady={(_slider, handle) => {
            setVirtual(handle);
            setItemIndex(handle?.itemIndex ?? 0);
          }}
          onChange={() => setItemIndex(virtual?.itemIndex ?? 0)}
        />
      </div>
      <p className="pg-readout">item {itemIndex}</p>
      <div className="pg-controls">
        <button type="button" onClick={() => virtual?.slideToItem(VIRTUAL_JUMP_ITEM)}>
          {`Go to item ${VIRTUAL_JUMP_ITEM}`}
        </button>
      </div>
    </div>
  );
}

function ReactVirtualSection() {
  return (
    <section className="pg-section" id="react-virtual">
      <h2>React virtual slides, 1000 items</h2>
      <p className="pg-note">Ten slide elements show 1000 items; React owns every node.</p>
      <VirtualBox isLoop />
      <VirtualBox isLoop={false} />
    </section>
  );
}

export function ReactSections() {
  return (
    <>
      <ReactLoopSection />
      <ReactBoundedSection />
      <ReactRowsSection />
      <ReactVirtualSection />
    </>
  );
}
