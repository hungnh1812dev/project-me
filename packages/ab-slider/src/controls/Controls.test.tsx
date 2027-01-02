import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Slider, SliderEventMap, SliderEventName } from '../engine';
import { AutoplayIndicator } from './AutoplayIndicator';
import { SliderCounter } from './SliderCounter';
import { SliderDots } from './SliderDots';
import { SliderProgressRings } from './SliderProgressRings';
import { useAutoplay, type UseAutoplayOptions } from './useAutoplay';

const INTERVAL_S = 2;
const INTERVAL_MS = INTERVAL_S * 1000;

interface FakeSlider {
  slider: Slider;
  slideNext: ReturnType<typeof vi.fn<() => void>>;
  slidePrev: ReturnType<typeof vi.fn<() => void>>;
  slideTo: ReturnType<typeof vi.fn<(index: number) => void>>;
  emit<Name extends SliderEventName>(name: Name, payload: SliderEventMap[Name]): void;
  setState(patch: Partial<Slider['state']>): void;
}

/** The hooks only read events, the root, the settings and the state, so a small stand-in is enough. */
function makeFakeSlider(isLoop = true): FakeSlider {
  const listeners = new Map<string, Set<(payload: never) => void>>();
  const root = document.createElement('div');
  document.body.append(root);
  const state = {
    index: 0,
    count: 5,
    lastIndex: 4,
    isActive: true,
    isAtStart: true,
    isAtEnd: false,
    isKeyboardFocused: false,
    offsets: [],
  };
  const slideNext = vi.fn<() => void>();
  const slidePrev = vi.fn<() => void>();
  const slideTo = vi.fn<(index: number) => void>();
  const slider = {
    root,
    settings: { isLoop },
    state,
    slideNext,
    slidePrev,
    slideTo,
    on(name: string, listener: (payload: never) => void) {
      const set = listeners.get(name) ?? new Set();
      set.add(listener);
      listeners.set(name, set);
      return () => set.delete(listener);
    },
  } as unknown as Slider;
  return {
    slider,
    slideNext,
    slidePrev,
    slideTo,
    emit: (name, payload) => {
      if (name === 'keyboardFocusChange') {
        state.isKeyboardFocused = (
          payload as SliderEventMap['keyboardFocusChange']
        ).isKeyboardFocused;
      }
      listeners.get(name)?.forEach((listener) => (listener as (event: unknown) => void)(payload));
    },
    setState: (patch) => Object.assign(state, patch),
  };
}

function stubReducedMotion(isReduced: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: isReduced })),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  stubReducedMotion(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function renderAutoplay(fake: FakeSlider, options: UseAutoplayOptions = {}) {
  return renderHook(() => useAutoplay(fake.slider, { intervalS: INTERVAL_S, ...options }));
}

describe('useAutoplay', () => {
  it('moves next every interval and a change restarts the full interval', () => {
    const fake = makeFakeSlider();
    renderAutoplay(fake);
    advance(INTERVAL_MS - 500);
    act(() => fake.emit('change', { index: 1, previousIndex: 0 }));
    advance(INTERVAL_MS - 1);
    expect(fake.slideNext).not.toHaveBeenCalled();
    advance(1);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
  });

  it('stops at lastIndex in bounded mode and goes on when the slider leaves the end', () => {
    const fake = makeFakeSlider(false);
    renderAutoplay(fake);
    fake.setState({ index: 4, isAtEnd: true });
    act(() => fake.emit('change', { index: 4, previousIndex: 3 }));
    advance(INTERVAL_MS * 3);
    expect(fake.slideNext).not.toHaveBeenCalled();
    fake.setState({ index: 3, isAtEnd: false });
    act(() => fake.emit('change', { index: 3, previousIndex: 4 }));
    advance(INTERVAL_MS);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
  });

  it('does not start under reduced motion until play() is called', () => {
    stubReducedMotion(true);
    const fake = makeFakeSlider();
    const { result } = renderAutoplay(fake);
    expect(result.current.isPlaying).toBe(false);
    advance(INTERVAL_MS * 2);
    expect(fake.slideNext).not.toHaveBeenCalled();
    act(() => result.current.play());
    advance(INTERVAL_MS);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
  });

  it('pauses while the tab is hidden and runs the remainder after', () => {
    const fake = makeFakeSlider();
    renderAutoplay(fake);
    advance(1500);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    fireEvent(document, new Event('visibilitychange'));
    advance(INTERVAL_MS * 3);
    expect(fake.slideNext).not.toHaveBeenCalled();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    advance(500);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
  });

  it('pauses while the slider is inactive', () => {
    const fake = makeFakeSlider();
    renderAutoplay(fake);
    fake.setState({ isActive: false });
    act(() => fake.emit('activeChange', { isActive: false }));
    advance(INTERVAL_MS * 2);
    expect(fake.slideNext).not.toHaveBeenCalled();
    fake.setState({ isActive: true });
    act(() => fake.emit('activeChange', { isActive: true }));
    advance(INTERVAL_MS);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
  });

  it('pauses on hover only when asked', () => {
    const hoverOn = makeFakeSlider();
    renderAutoplay(hoverOn, { pauseOnHover: true });
    fireEvent.mouseEnter(hoverOn.slider.root);
    advance(INTERVAL_MS * 2);
    expect(hoverOn.slideNext).not.toHaveBeenCalled();
    fireEvent.mouseLeave(hoverOn.slider.root);
    advance(INTERVAL_MS);
    expect(hoverOn.slideNext).toHaveBeenCalledTimes(1);

    const hoverOff = makeFakeSlider();
    renderAutoplay(hoverOff);
    fireEvent.mouseEnter(hoverOff.slider.root);
    advance(INTERVAL_MS);
    expect(hoverOff.slideNext).toHaveBeenCalledTimes(1);
  });

  it('pause() keeps the remaining time, and play() runs it once (AS-33)', () => {
    const fake = makeFakeSlider();
    const { result } = renderAutoplay(fake);
    advance(INTERVAL_MS - 500);
    act(() => result.current.pause());
    advance(INTERVAL_MS * 2);
    expect(fake.slideNext).not.toHaveBeenCalled();
    act(() => result.current.play());
    advance(499);
    expect(fake.slideNext).not.toHaveBeenCalled();
    advance(1);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
    advance(INTERVAL_MS - 1);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
    advance(1);
    expect(fake.slideNext).toHaveBeenCalledTimes(2);
  });

  it('pauses on focus when asked, and toggle and pause stop it', () => {
    const fake = makeFakeSlider();
    const { result } = renderAutoplay(fake, { pauseOnFocus: true });
    fireEvent.focusIn(fake.slider.root);
    advance(INTERVAL_MS * 2);
    expect(fake.slideNext).not.toHaveBeenCalled();
    fireEvent.focusOut(fake.slider.root);
    act(() => result.current.toggle());
    expect(result.current.isPlaying).toBe(false);
    advance(INTERVAL_MS * 2);
    expect(fake.slideNext).not.toHaveBeenCalled();
  });
});

function Pair({ first, second }: { first: FakeSlider; second: FakeSlider }) {
  const firstAutoplay = useAutoplay(first.slider, { intervalS: INTERVAL_S });
  const secondAutoplay = useAutoplay(second.slider, { intervalS: INTERVAL_S });
  const icon = (isPlaying: boolean) => (isPlaying ? 'pause-icon' : 'play-icon');
  return (
    <>
      <AutoplayIndicator slider={first.slider} autoplay={firstAutoplay} icon={icon} />
      <AutoplayIndicator slider={second.slider} autoplay={secondAutoplay} icon={icon} />
    </>
  );
}

describe('AutoplayIndicator', () => {
  it('shows a labelled button without an id while the slider has keyboard focus', () => {
    const first = makeFakeSlider();
    const second = makeFakeSlider();
    const { container } = render(<Pair first={first} second={second} />);
    expect(screen.queryByRole('button')).toBeNull();
    act(() => first.emit('keyboardFocusChange', { isKeyboardFocused: true }));
    const button = screen.getByRole('button', { name: 'Pause' });
    expect(button.getAttribute('type')).toBe('button');
    expect(button.textContent).toBe('pause-icon');
    expect(container.querySelector('[id]')).toBeNull();
    act(() => first.emit('keyboardFocusChange', { isKeyboardFocused: false }));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('Space inside one slider toggles only that slider', () => {
    const first = makeFakeSlider();
    const second = makeFakeSlider();
    render(<Pair first={first} second={second} />);
    act(() => first.emit('keyboardFocusChange', { isKeyboardFocused: true }));
    act(() => second.emit('keyboardFocusChange', { isKeyboardFocused: true }));
    fireEvent.keyDown(first.slider.root, { key: ' ' });
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Play');
    expect(buttons[1]?.getAttribute('aria-label')).toBe('Pause');
    advance(INTERVAL_MS);
    expect(first.slideNext).not.toHaveBeenCalled();
    expect(second.slideNext).toHaveBeenCalledTimes(1);
  });

  it('Space does nothing while the slider has no keyboard focus', () => {
    const first = makeFakeSlider();
    const second = makeFakeSlider();
    render(<Pair first={first} second={second} />);
    fireEvent.keyDown(first.slider.root, { key: ' ' });
    act(() => first.emit('keyboardFocusChange', { isKeyboardFocused: true }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  });

  it('keeps the focus in the slider on a mouse press, and is no Tab stop of its own', () => {
    const first = makeFakeSlider();
    render(<Pair first={first} second={makeFakeSlider()} />);
    act(() => first.emit('keyboardFocusChange', { isKeyboardFocused: true }));
    const button = screen.getByRole('button');
    expect(fireEvent.mouseDown(button)).toBe(false);
    expect(button).toHaveAttribute('tabindex', '-1');
  });

  it('a click toggles and takes its labels from the labels prop', () => {
    const fake = makeFakeSlider();
    function Single() {
      const autoplay = useAutoplay(fake.slider, { intervalS: INTERVAL_S });
      return (
        <AutoplayIndicator
          slider={fake.slider}
          autoplay={autoplay}
          icon={() => null}
          labels={{ pause: 'Stop', play: 'Start' }}
        />
      );
    }
    render(<Single />);
    act(() => fake.emit('keyboardFocusChange', { isKeyboardFocused: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
  });
});

describe('SliderDots', () => {
  it('renders lastIndex + 1 buttons, marks only the current one and follows change', () => {
    const fake = makeFakeSlider();
    render(<SliderDots slider={fake.slider} />);
    const dots = screen.getAllByRole('button');
    expect(dots).toHaveLength(5);
    expect(dots[0]).toHaveAttribute('aria-current', 'true');
    expect(dots.filter((dot) => dot.hasAttribute('aria-current'))).toHaveLength(1);
    expect(dots[2]).toHaveAccessibleName('Go to slide 3');
    fake.setState({ index: 3 });
    act(() => fake.emit('change', { index: 3, previousIndex: 0 }));
    const updated = screen.getAllByRole('button');
    expect(updated[3]).toHaveAttribute('aria-current', 'true');
    expect(updated[0]).not.toHaveAttribute('aria-current');
  });

  it('goes to the clicked position, uses custom labels and hides while inactive', () => {
    const fake = makeFakeSlider();
    render(<SliderDots slider={fake.slider} labels={{ goToSlide: 'Aller a {n}' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Aller a 2' }));
    expect(fake.slideTo).toHaveBeenCalledWith(1);
    fake.setState({ isActive: false });
    act(() => fake.emit('activeChange', { isActive: false }));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('SliderCounter', () => {
  it('shows two-digit padded text and moves with the buttons', () => {
    const fake = makeFakeSlider();
    const { container } = render(<SliderCounter slider={fake.slider} />);
    expect(container.textContent).toContain('01 / 05');
    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous slide' }));
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
    expect(fake.slidePrev).toHaveBeenCalledTimes(1);
  });

  it('disables previous at the start and next at the end in bounded mode, live', () => {
    const fake = makeFakeSlider(false);
    render(<SliderCounter slider={fake.slider} />);
    expect(screen.getByRole('button', { name: 'Previous slide' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next slide' })).toBeEnabled();
    fake.setState({ index: 4, isAtStart: false, isAtEnd: true });
    act(() => fake.emit('change', { index: 4, previousIndex: 0 }));
    expect(screen.getByRole('button', { name: 'Previous slide' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next slide' })).toBeDisabled();
  });

  it('hides while the slider is inactive', () => {
    const fake = makeFakeSlider();
    render(<SliderCounter slider={fake.slider} />);
    fake.setState({ isActive: false });
    act(() => fake.emit('activeChange', { isActive: false }));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('never disables a button in loop mode', () => {
    const fake = makeFakeSlider(true);
    fake.setState({ isAtStart: true, isAtEnd: true });
    render(<SliderCounter slider={fake.slider} />);
    expect(screen.getByRole('button', { name: 'Previous slide' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next slide' })).toBeEnabled();
  });

  it('replaces the text, the arrows and the labels', () => {
    const fake = makeFakeSlider();
    const { container } = render(
      <SliderCounter
        slider={fake.slider}
        renderCount={(index, count) => `${index + 1} of ${count}`}
        arrowIcon={(direction) => `icon-${direction}`}
        labels={{ next: 'Suivant' }}
      />,
    );
    expect(container.textContent).toContain('1 of 5');
    expect(screen.getByRole('button', { name: 'Suivant' })).toHaveTextContent('icon-next');
  });

  it('draws chevrons when arrowStyle is chevron', () => {
    const fake = makeFakeSlider();
    render(<SliderCounter slider={fake.slider} arrowStyle="chevron" />);
    expect(screen.getByRole('button', { name: 'Next slide' })).toHaveTextContent('\u203A');
  });
});

const RESUME_DELAY_MS = 500;
const FRAME_TOLERANCE = 0.05;

function selectedRingFill(container: HTMLElement): number {
  const circle = container.querySelector(
    '[aria-current="true"] .ab-slider-rings__progress',
  ) as SVGCircleElement;
  const circumference = Number(circle.getAttribute('stroke-dasharray'));
  return 1 - Number(circle.getAttribute('stroke-dashoffset')) / circumference;
}

function renderRings(
  fake: FakeSlider,
  props: Partial<React.ComponentProps<typeof SliderProgressRings>> = {},
) {
  return render(
    <SliderProgressRings
      slider={fake.slider}
      intervalS={INTERVAL_S}
      resumeDelayMs={RESUME_DELAY_MS}
      {...props}
    />,
  );
}

describe('SliderProgressRings', () => {
  it('renders one labelled button per position, one current, and does not call slideTo on mount', () => {
    const fake = makeFakeSlider();
    renderRings(fake);
    const rings = screen.getAllByRole('button');
    expect(rings).toHaveLength(5);
    expect(rings[2]).toHaveAccessibleName('Go to slide 3');
    expect(rings[0]).toHaveAttribute('aria-current', 'true');
    expect(rings[0]).toHaveAttribute('type', 'button');
    expect(fake.slideTo).not.toHaveBeenCalled();
    expect(fake.slideNext).not.toHaveBeenCalled();
    fireEvent.click(rings[3] as HTMLElement);
    expect(fake.slideTo).toHaveBeenCalledWith(3);
  });

  it('fills over exactly intervalS, then moves next', () => {
    const fake = makeFakeSlider();
    const { container } = renderRings(fake);
    advance(INTERVAL_MS / 2);
    expect(Math.abs(selectedRingFill(container) - 0.5)).toBeLessThan(FRAME_TOLERANCE);
    advance(INTERVAL_MS / 2 - 1);
    expect(fake.slideNext).not.toHaveBeenCalled();
    advance(1);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
  });

  it('fillTwice fills, empties in the same time, then moves next', () => {
    const fake = makeFakeSlider();
    const { container } = renderRings(fake, { fillTwice: true });
    advance(INTERVAL_MS);
    expect(fake.slideNext).not.toHaveBeenCalled();
    advance(INTERVAL_MS / 2);
    expect(Math.abs(selectedRingFill(container) - 0.5)).toBeLessThan(FRAME_TOLERANCE);
    advance(INTERVAL_MS / 2 - 1);
    expect(fake.slideNext).not.toHaveBeenCalled();
    advance(1);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
  });

  it('never moves the slider under reduced motion; a ring still goes to its position (AS-15)', () => {
    stubReducedMotion(true);
    const fake = makeFakeSlider();
    render(<SliderProgressRings slider={fake.slider} intervalS={INTERVAL_S} />);
    advance(INTERVAL_MS * 3);
    expect(fake.slideNext).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button')[2] as HTMLElement);
    expect(fake.slideTo).toHaveBeenCalledWith(2);
  });

  it('hover pauses and resumes resumeDelayMs after it ends, with the exact remainder', () => {
    const fake = makeFakeSlider();
    renderRings(fake, { pauseOnHover: true });
    advance(INTERVAL_MS - 400);
    fireEvent.mouseEnter(fake.slider.root);
    advance(INTERVAL_MS * 3);
    expect(fake.slideNext).not.toHaveBeenCalled();
    fireEvent.mouseLeave(fake.slider.root);
    advance(RESUME_DELAY_MS + 399);
    expect(fake.slideNext).not.toHaveBeenCalled();
    advance(1);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
  });

  it('press pauses until release plus the resume delay; hover is ignored unless asked', () => {
    const fake = makeFakeSlider();
    renderRings(fake, { pauseOnPress: true });
    fireEvent.mouseEnter(fake.slider.root);
    fireEvent.pointerDown(fake.slider.root);
    advance(INTERVAL_MS * 2);
    expect(fake.slideNext).not.toHaveBeenCalled();
    fireEvent.pointerUp(window);
    advance(RESUME_DELAY_MS + INTERVAL_MS - 1);
    expect(fake.slideNext).not.toHaveBeenCalled();
    advance(1);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
  });

  it('the paused prop pauses, and resume counts from the last cause', () => {
    const fake = makeFakeSlider();
    const { rerender } = renderRings(fake, { paused: true });
    advance(INTERVAL_MS * 2);
    expect(fake.slideNext).not.toHaveBeenCalled();
    rerender(
      <SliderProgressRings
        slider={fake.slider}
        intervalS={INTERVAL_S}
        resumeDelayMs={RESUME_DELAY_MS}
      />,
    );
    advance(RESUME_DELAY_MS + INTERVAL_MS - 1);
    expect(fake.slideNext).not.toHaveBeenCalled();
    advance(1);
    expect(fake.slideNext).toHaveBeenCalledTimes(1);
  });

  it('pauses while the slider is inactive and restarts the fill on change', () => {
    const fake = makeFakeSlider();
    renderRings(fake);
    advance(INTERVAL_MS - 100);
    act(() => fake.emit('change', { index: 1, previousIndex: 0 }));
    advance(INTERVAL_MS - 1);
    expect(fake.slideNext).not.toHaveBeenCalled();
    fake.setState({ isActive: false });
    act(() => fake.emit('activeChange', { isActive: false }));
    advance(INTERVAL_MS * 3);
    expect(fake.slideNext).not.toHaveBeenCalled();
  });

  it('replaces the default number with renderRingContent', () => {
    const fake = makeFakeSlider();
    const { container } = renderRings(fake, {
      renderRingContent: (index, radius, innerRadius) => (
        <text data-testid={`content-${index}`}>{`${radius}-${innerRadius}`}</text>
      ),
    });
    expect(container.querySelector('.ab-slider-rings__number')).toBeNull();
    expect(screen.getByTestId('content-0').textContent).toBe('20-17');
  });
});
