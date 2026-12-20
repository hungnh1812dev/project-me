import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Slider, SliderEventMap, SliderEventName } from '../engine';
import { AutoplayIndicator } from './AutoplayIndicator';
import { useAutoplay, type UseAutoplayOptions } from './useAutoplay';

const INTERVAL_S = 2;
const INTERVAL_MS = INTERVAL_S * 1000;

interface FakeSlider {
  slider: Slider;
  slideNext: ReturnType<typeof vi.fn<() => void>>;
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
  const slider = {
    root,
    settings: { isLoop },
    state,
    slideNext,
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
