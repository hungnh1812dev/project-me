import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RevealOnView, type RevealEngine } from './RevealOnView';

const VIEWPORT_HEIGHT_PX = 800;
const BELOW_FIRST_SCREEN_TOP_PX = 2000;
const IN_VIEW_TOP_PX = 100;

let pathCount = 0;

/** A fresh path per test: the visit memory lives in the module. */
function openNewPath() {
  window.history.pushState({}, '', `/path-${(pathCount += 1)}`);
}

function placeAt(element: HTMLElement, top: number) {
  element.getBoundingClientRect = () => ({ top }) as DOMRect;
}

function fakeEngine(overrides: Partial<RevealEngine<string>> = {}) {
  const engine: RevealEngine<string> = {
    load: vi.fn<RevealEngine<string>['load']>(() => Promise.resolve('library')),
    play: vi.fn<RevealEngine<string>['play']>(() => Promise.resolve()),
    ...overrides,
  };
  return engine;
}

async function flushLoad() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function scrollTo(element: HTMLElement, top: number) {
  placeAt(element, top);
  window.dispatchEvent(new Event('scroll'));
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

function stubReducedMotion(isReduced: boolean) {
  window.matchMedia = vi
    .fn<typeof window.matchMedia>()
    .mockReturnValue({ matches: isReduced } as MediaQueryList);
}

function mountAt(top: number, engine: RevealEngine<string>, targetsAre: 'self' | 'children') {
  openNewPath();
  const rectSpy = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue({ top } as DOMRect);
  const view = render(
    <RevealOnView as="h2" targetsAre={targetsAre} engine={engine} data-testid="target">
      <span>Heading</span>
    </RevealOnView>,
  );
  rectSpy.mockRestore();
  return view;
}

beforeEach(() => {
  window.innerHeight = VIEWPORT_HEIGHT_PX;
  stubReducedMotion(false);
});

describe('RevealOnView', () => {
  it('is the element `as` names, holding its children', () => {
    mountAt(BELOW_FIRST_SCREEN_TOP_PX, fakeEngine(), 'self');
    const target = screen.getByTestId('target');
    expect(target.tagName).toBe('H2');
    expect(target.firstElementChild?.tagName).toBe('SPAN');
  });

  it('shows a target on the first screen at once and plays nothing', async () => {
    const engine = fakeEngine();
    mountAt(IN_VIEW_TOP_PX, engine, 'self');
    await flushLoad();
    expect(screen.getByTestId('target').style.opacity).toBe('');
    expect(engine.play).not.toHaveBeenCalled();
  });

  it('hides a target below the first screen, plays it once when it comes into view, then clears the style', async () => {
    const engine = fakeEngine();
    mountAt(BELOW_FIRST_SCREEN_TOP_PX, engine, 'self');
    const target = screen.getByTestId('target');
    placeAt(target, BELOW_FIRST_SCREEN_TOP_PX);
    await flushLoad();
    expect(target.style.opacity).toBe('0');

    await scrollTo(target, IN_VIEW_TOP_PX);
    expect(engine.play).toHaveBeenCalledExactlyOnceWith('library', [target]);
    await flushLoad();
    expect(target.style.opacity).toBe('');
    expect(target.style.transform).toBe('');

    await scrollTo(target, BELOW_FIRST_SCREEN_TOP_PX);
    await scrollTo(target, IN_VIEW_TOP_PX);
    expect(engine.play).toHaveBeenCalledTimes(1);
  });

  it('shows a target that a jump to an anchor left above the viewport', async () => {
    const engine = fakeEngine();
    mountAt(BELOW_FIRST_SCREEN_TOP_PX, engine, 'self');
    const target = screen.getByTestId('target');
    placeAt(target, BELOW_FIRST_SCREEN_TOP_PX);
    await flushLoad();
    await scrollTo(target, -3000);
    expect(engine.play).toHaveBeenCalledTimes(1);
  });

  it('shows a hidden target when the focus moves into it', async () => {
    const engine = fakeEngine();
    mountAt(BELOW_FIRST_SCREEN_TOP_PX, engine, 'self');
    const target = screen.getByTestId('target');
    placeAt(target, BELOW_FIRST_SCREEN_TOP_PX);
    await flushLoad();
    act(() => {
      target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(engine.play).toHaveBeenCalledTimes(1);
  });

  it('treats each direct child of a group as a target and hides only those below the first screen', async () => {
    const engine = fakeEngine();
    openNewPath();
    render(
      <RevealOnView as="ul" targetsAre="children" engine={engine} data-testid="group">
        <li data-testid="first">One</li>
        <li data-testid="second">Two</li>
      </RevealOnView>,
    );
    placeAt(screen.getByTestId('first'), IN_VIEW_TOP_PX);
    placeAt(screen.getByTestId('second'), BELOW_FIRST_SCREEN_TOP_PX);
    await flushLoad();
    expect(screen.getByTestId('first').style.opacity).toBe('');
    expect(screen.getByTestId('second').style.opacity).toBe('0');
    expect(screen.getByTestId('group').style.opacity).toBe('');
  });

  it('hides nothing and loads nothing under reduced motion', async () => {
    stubReducedMotion(true);
    const engine = fakeEngine();
    mountAt(BELOW_FIRST_SCREEN_TOP_PX, engine, 'self');
    await flushLoad();
    expect(engine.load).not.toHaveBeenCalled();
    expect(screen.getByTestId('target').style.opacity).toBe('');
  });

  it('hides nothing when the library fails to load', async () => {
    const engine = fakeEngine({
      load: vi.fn<RevealEngine<string>['load']>(() => Promise.reject(new Error('chunk blocked'))),
    });
    mountAt(BELOW_FIRST_SCREEN_TOP_PX, engine, 'self');
    await flushLoad();
    expect(screen.getByTestId('target').style.opacity).toBe('');
  });

  it('shows the target again when the effect fails while playing', async () => {
    const engine = fakeEngine({
      play: vi.fn<RevealEngine<string>['play']>(() => Promise.reject(new Error('boom'))),
    });
    mountAt(BELOW_FIRST_SCREEN_TOP_PX, engine, 'self');
    const target = screen.getByTestId('target');
    placeAt(target, BELOW_FIRST_SCREEN_TOP_PX);
    await flushLoad();
    await scrollTo(target, IN_VIEW_TOP_PX);
    await flushLoad();
    expect(target.style.opacity).toBe('');
  });

  it('does not hide again when the page is opened again in the same visit', async () => {
    const engine = fakeEngine();
    openNewPath();
    const first = render(
      <RevealOnView targetsAre="self" engine={engine}>
        x
      </RevealOnView>,
    );
    await flushLoad();
    first.unmount();
    render(
      <RevealOnView targetsAre="self" engine={engine} data-testid="again">
        x
      </RevealOnView>,
    );
    await flushLoad();
    expect(engine.load).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('again').style.opacity).toBe('');
  });
});
