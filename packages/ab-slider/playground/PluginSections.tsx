import { useEffect, useRef } from 'react';

import { createSlider, type Slider, type SliderOptions } from '../src/engine';
import {
  CoverflowPlugin,
  FocusPlugin,
  SpringPlugin,
  StackPlugin,
  TopCardPlugin,
} from '../src/plugins';

interface PluginSection {
  id: string;
  title: string;
  note: string;
  isVertical?: boolean;
  createOptions: () => SliderOptions;
}

const SLIDE_COUNT = 7;
const SLIDE_SIZE = '40%';

/** Options are built per mount: a plugin keeps state for one slider only. */
const SECTIONS: readonly PluginSection[] = [
  {
    id: 'coverflow-horizontal',
    title: 'Coverflow horizontal',
    note: 'Neighbours sit behind the selected slide, turned and faded; the weight variable follows the move.',
    createOptions: () => ({
      align: 'center',
      plugins: [
        new CoverflowPlugin({ depth: 250, stretchX: 60, rotate: 35, scale: 0.15, opacity: 0.3 }),
      ],
    }),
  },
  {
    id: 'coverflow-vertical',
    title: 'Coverflow vertical',
    note: 'The same effect along the vertical axis.',
    isVertical: true,
    createOptions: () => ({
      align: 'center',
      direction: 'vertical',
      plugins: [
        new CoverflowPlugin({ depth: 250, stretchX: 60, rotate: 35, scale: 0.15, opacity: 0.3 }),
      ],
    }),
  },
  {
    id: 'focus-horizontal',
    title: 'Focus horizontal',
    note: 'The selected slide keeps full size; the others shrink with distance.',
    createOptions: () => ({ align: 'center', plugins: [new FocusPlugin()] }),
  },
  {
    id: 'focus-vertical',
    title: 'Focus vertical',
    note: 'The same effect along the vertical axis.',
    isVertical: true,
    createOptions: () => ({
      align: 'center',
      direction: 'vertical',
      plugins: [new FocusPlugin()],
    }),
  },
  {
    id: 'spring-horizontal',
    title: 'Spring horizontal',
    note: 'One drag moves one slide; each slide follows with a stagger from the leading edge and a short tilt.',
    createOptions: () => ({ plugins: [new SpringPlugin()] }),
  },
  {
    id: 'spring-vertical',
    title: 'Spring vertical',
    note: 'The same move along the vertical axis.',
    isVertical: true,
    createOptions: () => ({ direction: 'vertical', plugins: [new SpringPlugin()] }),
  },
  {
    id: 'stack-horizontal',
    title: 'Stack horizontal',
    note: 'Cards pile up behind the selected one; the top card leaves turned and faded.',
    createOptions: () => ({ loop: false, plugins: [new StackPlugin()] }),
  },
  {
    id: 'stack-vertical',
    title: 'Stack vertical',
    note: 'The same pile along the vertical axis.',
    isVertical: true,
    createOptions: () => ({
      loop: false,
      direction: 'vertical',
      plugins: [new StackPlugin({ topRotateZ: 0, topRotateX: 10 })],
    }),
  },
  {
    id: 'top-card-horizontal',
    title: 'Top card horizontal',
    note: 'Only the top card moves and fades; the next card waits under it.',
    createOptions: () => ({
      plugins: [new TopCardPlugin({ topStretchX: 0.6, topRotateZ: 12, topProgress: 1 })],
    }),
  },
  {
    id: 'top-card-vertical',
    title: 'Top card vertical',
    note: 'The same effect along the vertical axis.',
    isVertical: true,
    createOptions: () => ({
      direction: 'vertical',
      plugins: [new TopCardPlugin({ topStretchX: 0.6, topRotateX: 12 })],
    }),
  },
  {
    id: 'focus-inactive',
    title: 'Focus inactive',
    note: 'Too few slides to fill the box, so the slider is inactive and Focus resets every slide.',
    createOptions: () => ({ plugins: [new FocusPlugin()] }),
  },
];

export const PLUGIN_SECTION_LINKS = SECTIONS.map(({ id, title }) => ({ id, title }));

function PluginDemo({ section }: { section: PluginSection }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<Slider | null>(null);
  const slideCount = section.id === 'focus-inactive' ? 2 : SLIDE_COUNT;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.parentElement?.style.setProperty('--ab-slider-slide-size', SLIDE_SIZE);
    const slider = createSlider(root, section.createOptions());
    sliderRef.current = slider;
    return () => {
      slider.destroy();
      sliderRef.current = null;
    };
  }, [section]);

  return (
    <section className="pg-section" id={section.id}>
      <h2>{section.title}</h2>
      <p className="pg-note">{section.note}</p>
      <div
        className={['pg-box', section.isVertical ? 'pg-vertical' : ''].filter(Boolean).join(' ')}
      >
        <div ref={rootRef} aria-label={section.title}>
          <div>
            {Array.from({ length: slideCount }, (_, slideIndex) => (
              <div key={slideIndex}>
                <div className="pg-slide">{slideIndex + 1}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="pg-controls">
        <button type="button" onClick={() => sliderRef.current?.slidePrev()}>
          Previous
        </button>
        <button type="button" onClick={() => sliderRef.current?.slideNext()}>
          Next
        </button>
      </div>
    </section>
  );
}

export function PluginSections() {
  return (
    <>
      {SECTIONS.map((section) => (
        <PluginDemo key={section.id} section={section} />
      ))}
    </>
  );
}
