import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { createSlider, type Slider, type SliderOptions } from '../src/engine';

interface EngineSection {
  id: string;
  title: string;
  note: string;
  slideCount: number;
  /** Length of a slide along the direction: a CSS length for `--ab-slider-slide-size`. */
  slideSize: string;
  options: SliderOptions;
  isVertical?: boolean;
  isResizable?: boolean;
  isSlideSizeAdjustable?: boolean;
  isRecreatable?: boolean;
  /** Each slide holds a link, to check that a drag does not click it. */
  hasLinks?: boolean;
}

const MIN_SLIDE_SIZE_PX = 80;
const MAX_SLIDE_SIZE_PX = 400;
const SLIDE_SIZE_STEP_PX = 20;
const INACTIVE_SLIDE_SIZE_PX = 120;

const SECTIONS: readonly EngineSection[] = [
  {
    id: 'loop',
    title: 'Loop',
    note: 'Five slides wrap around with no jump. Go to 5 from 1 takes one step back.',
    slideCount: 5,
    slideSize: '40%',
    options: { loop: true },
  },
  {
    id: 'bounded',
    title: 'Bounded',
    note: 'The first slide cannot go before the start; the last stops at its end position.',
    slideCount: 6,
    slideSize: '40%',
    options: { loop: false },
  },
  {
    id: 'align-start',
    title: 'Align start',
    note: 'The selected slide sits at the start of the root.',
    slideCount: 5,
    slideSize: '30%',
    options: { loop: true, align: 'start' },
  },
  {
    id: 'align-center',
    title: 'Align center',
    note: 'The selected slide sits in the middle of the root.',
    slideCount: 5,
    slideSize: '30%',
    options: { loop: true, align: 'center' },
  },
  {
    id: 'align-end',
    title: 'Align end',
    note: 'The selected slide sits at the end of the root.',
    slideCount: 5,
    slideSize: '30%',
    options: { loop: true, align: 'end' },
  },
  {
    id: 'vertical',
    title: 'Vertical',
    note: 'Same engine along the vertical axis; the height comes from --ab-slider-height.',
    slideCount: 5,
    slideSize: '50%',
    options: { loop: true, direction: 'vertical' },
    isVertical: true,
  },
  {
    id: 'fill-edges',
    title: 'Fill edges',
    note: 'Bounded; the last reachable slide is the one that still fills the root.',
    slideCount: 8,
    slideSize: '25%',
    options: { loop: false, fillEdges: true },
  },
  {
    id: 'two-slides',
    title: 'Two slides (loop)',
    note: 'The shortest way round with two slides.',
    slideCount: 2,
    slideSize: '70%',
    options: { loop: true },
  },
  {
    id: 'three-slides',
    title: 'Three slides (loop)',
    note: 'The shortest way round with three slides.',
    slideCount: 3,
    slideSize: '50%',
    options: { loop: true },
  },
  {
    id: 'ten-slides',
    title: 'Ten slides (loop)',
    note: 'Go to 10 from 1 moves one slide back, not nine forward.',
    slideCount: 10,
    slideSize: '40%',
    options: { loop: true },
  },
  {
    id: 'links',
    title: 'Links in slides',
    note: 'Click a link: it opens. Drag from a link past 8 px: it does not.',
    slideCount: 5,
    slideSize: '40%',
    options: { loop: true },
    hasLinks: true,
  },
  {
    id: 'throw-limit',
    title: 'Throw limit',
    note: 'maxThrowSlides is 1: a hard flick moves one slide, never more. Bounded, so the ends resist and bounce back.',
    slideCount: 8,
    slideSize: '40%',
    options: { loop: false, maxThrowSlides: 1 },
  },
  {
    id: 'spring-settle',
    title: 'Spring settle',
    note: 'settle is spring: a move starts from the present place and speed and never overshoots; press Next twice quickly to end two slides on. A release settles at most one slide away; the ends give and ease back.',
    slideCount: 8,
    slideSize: '40%',
    options: { loop: false, settle: 'spring' },
  },
  {
    id: 'inactive',
    title: 'Inactive',
    note: 'The slides do not fill the box, so the slider is inactive. Drag the box corner or widen the slides to turn it active.',
    slideCount: 5,
    slideSize: `${INACTIVE_SLIDE_SIZE_PX}px`,
    options: { loop: true },
    isResizable: true,
    isSlideSizeAdjustable: true,
  },
  {
    id: 'destroy-create',
    title: 'Destroy and create',
    note: 'Destroys the slider, then creates a new one on the same markup. One working slider is left.',
    slideCount: 5,
    slideSize: '40%',
    options: { loop: true },
    isRecreatable: true,
  },
];

export const ENGINE_SECTION_LINKS = SECTIONS.map(({ id, title }) => ({ id, title }));

function describeState(slider: Slider | null): string {
  if (!slider) return 'no slider';
  const { index, count, isActive, isAtStart, isAtEnd, isKeyboardFocused } = slider.state;
  return [
    `slide ${index + 1} of ${count}`,
    isActive ? 'active' : 'inactive',
    `at start: ${isAtStart ? 'yes' : 'no'}`,
    `at end: ${isAtEnd ? 'yes' : 'no'}`,
    `keyboard focus: ${isKeyboardFocused ? 'yes' : 'no'}`,
  ].join(' · ');
}

function EngineDemo({ section }: { section: EngineSection }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<Slider | null>(null);
  const unbindRef = useRef<() => void>(() => undefined);
  const readoutListenersRef = useRef(new Set<() => void>());
  const [createdCount, setCreatedCount] = useState(1);
  const [clickedLink, setClickedLink] = useState<number | null>(null);
  const [slideSizePx, setSlideSizePx] = useState(INACTIVE_SLIDE_SIZE_PX);
  const { options } = section;

  const slideSize = section.isSlideSizeAdjustable ? `${slideSizePx}px` : section.slideSize;

  // Declared before the create effect: the slides need their size when the slider measures them.
  useEffect(() => {
    boxRef.current?.style.setProperty('--ab-slider-slide-size', slideSize);
    sliderRef.current?.refresh();
  }, [slideSize]);

  const notifyReadout = useCallback(() => {
    readoutListenersRef.current.forEach((listener) => listener());
  }, []);

  const subscribeReadout = useCallback((listener: () => void) => {
    readoutListenersRef.current.add(listener);
    return () => {
      readoutListenersRef.current.delete(listener);
    };
  }, []);

  const createCurrentSlider = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const slider = createSlider(root, options);
    const unsubscribers = [
      slider.on('change', notifyReadout),
      slider.on('activeChange', notifyReadout),
      slider.on('resize', notifyReadout),
      slider.on('keyboardFocusChange', notifyReadout),
    ];
    sliderRef.current = slider;
    unbindRef.current = () => unsubscribers.forEach((unsubscribe) => unsubscribe());
    notifyReadout();
  }, [options, notifyReadout]);

  const destroyCurrentSlider = useCallback(() => {
    unbindRef.current();
    sliderRef.current?.destroy();
    sliderRef.current = null;
    notifyReadout();
  }, [notifyReadout]);

  useEffect(() => {
    createCurrentSlider();
    return destroyCurrentSlider;
  }, [createCurrentSlider, destroyCurrentSlider]);

  function recreateSlider() {
    destroyCurrentSlider();
    createCurrentSlider();
    setCreatedCount((count) => count + 1);
  }

  const readout = useSyncExternalStore(subscribeReadout, () => describeState(sliderRef.current));

  const boxClass = [
    'pg-box',
    section.isResizable ? 'pg-box--resizable' : '',
    section.isVertical ? 'pg-vertical' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section className="pg-section" id={section.id}>
      <h2>{section.title}</h2>
      <p className="pg-note">{section.note}</p>
      <div ref={boxRef} className={boxClass}>
        <div ref={rootRef} aria-label={section.title}>
          <div>
            {Array.from({ length: section.slideCount }, (_, slideIndex) => (
              <div key={slideIndex}>
                <div className="pg-slide">
                  {section.hasLinks ? (
                    <a
                      href={`#${section.id}`}
                      onClick={(event) => {
                        event.preventDefault();
                        setClickedLink(slideIndex + 1);
                      }}
                    >
                      Open {slideIndex + 1}
                    </a>
                  ) : (
                    slideIndex + 1
                  )}
                </div>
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
        {Array.from({ length: section.slideCount }, (_, slideIndex) => (
          <button
            key={slideIndex}
            type="button"
            onClick={() => sliderRef.current?.slideTo(slideIndex)}
          >
            Go to {slideIndex + 1}
          </button>
        ))}
        {section.isSlideSizeAdjustable ? (
          <label>
            Slide width {slideSizePx}px{' '}
            <input
              type="range"
              min={MIN_SLIDE_SIZE_PX}
              max={MAX_SLIDE_SIZE_PX}
              step={SLIDE_SIZE_STEP_PX}
              value={slideSizePx}
              onChange={(event) => setSlideSizePx(Number(event.target.value))}
            />
          </label>
        ) : null}
        {section.isRecreatable ? (
          <button type="button" onClick={recreateSlider}>
            Destroy and create
          </button>
        ) : null}
      </div>
      <p className="pg-readout" aria-live="polite">
        {readout}
        {section.isRecreatable
          ? ` · created ${createdCount} time${createdCount === 1 ? '' : 's'}`
          : ''}
        {section.hasLinks ? ` · last link clicked: ${clickedLink ?? 'none'}` : ''}
      </p>
    </section>
  );
}

export function EngineSections() {
  return (
    <>
      {SECTIONS.map((section) => (
        <EngineDemo key={section.id} section={section} />
      ))}
    </>
  );
}
