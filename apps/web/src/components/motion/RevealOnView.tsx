'use client';

import { createElement, useEffect, useState, type HTMLAttributes, type ReactNode } from 'react';

/** How far a hidden target sits below its place before it rises (AM-17). */
export const REVEAL_DISTANCE_PX = 28;
/** A target is below the first screen when its top is at or under this share of the viewport height. */
const REVEAL_VIEWPORT_RATIO = 0.92;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const HIDDEN_OPACITY = '0';
const CLEARED_STYLE_PROPERTIES = ['opacity', 'transform'] as const;

/** The animation library of one wrapper: loaded after the first paint, and the effect it plays. */
export interface RevealEngine<Library> {
  load: () => Promise<Library>;
  play: (library: Library, targets: HTMLElement[]) => Promise<void>;
}

export type RevealTag =
  | 'div'
  | 'section'
  | 'article'
  | 'aside'
  | 'nav'
  | 'header'
  | 'figure'
  | 'h2'
  | 'h3'
  | 'p'
  | 'ul'
  | 'ol'
  | 'li';

export interface RevealOnViewProps extends HTMLAttributes<HTMLElement> {
  /** The tag the wrapper is; it adds no element of its own (web RULES "Motion" 1). */
  as?: RevealTag;
  children: ReactNode;
}

/** Paths whose targets were already handled in this visit: coming back shows them as they are. */
const handledPaths = new Set<string>();

function isBelowFirstScreen(target: HTMLElement): boolean {
  return target.getBoundingClientRect().top >= window.innerHeight * REVEAL_VIEWPORT_RATIO;
}

function showTargets(targets: HTMLElement[]): void {
  for (const target of targets) {
    for (const property of CLEARED_STYLE_PROPERTIES) target.style.removeProperty(property);
  }
}

function hideTargets(targets: HTMLElement[]): void {
  for (const target of targets) {
    target.style.opacity = HIDDEN_OPACITY;
    target.style.transform = `translateY(${REVEAL_DISTANCE_PX}px)`;
  }
}

/**
 * Hides the targets that sit below the first screen once the library is loaded, and plays them in as they
 * come into view, once. Nothing is hidden with no script, a library that failed to load, reduced motion,
 * or a path already seen in this visit (AM-17).
 */
function useRevealOnView<Library>(
  element: HTMLElement | null,
  targetsAre: 'self' | 'children',
  engine: RevealEngine<Library>,
): void {
  useEffect(() => {
    if (element === null) return;
    const pathname = window.location.pathname;
    if (window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches === true || handledPaths.has(pathname))
      return;
    // Added after this commit's effects have run, so every wrapper of the page sees the path as new.
    const markHandled = setTimeout(() => handledPaths.add(pathname), 0);
    let isStopped = false;
    let remaining: HTMLElement[] = [];
    let stopListening = () => {};
    engine
      .load()
      .then((library) => {
        if (isStopped) return;
        const candidates =
          targetsAre === 'self' ? [element] : Array.from(element.children).filter(isHtmlElement);
        remaining = candidates.filter(isBelowFirstScreen);
        if (remaining.length === 0) return;
        hideTargets(remaining);
        const playIn = (ready: HTMLElement[]) => {
          if (ready.length === 0) return;
          remaining = remaining.filter((target) => !ready.includes(target));
          engine
            .play(library, ready)
            .catch(() => {})
            .finally(() => showTargets(ready));
          if (remaining.length === 0) stopListening();
        };
        let isFrameQueued = false;
        const playVisible = () => {
          isFrameQueued = false;
          if (isStopped) return;
          playIn(remaining.filter((target) => !isBelowFirstScreen(target)));
        };
        const queueCheck = () => {
          if (isFrameQueued) return;
          isFrameQueued = true;
          requestAnimationFrame(playVisible);
        };
        const playFocused = (event: FocusEvent) => {
          playIn(remaining.filter((target) => target.contains(event.target as Node | null)));
        };
        window.addEventListener('scroll', queueCheck, { passive: true });
        window.addEventListener('resize', queueCheck);
        element.addEventListener('focusin', playFocused);
        stopListening = () => {
          window.removeEventListener('scroll', queueCheck);
          window.removeEventListener('resize', queueCheck);
          element.removeEventListener('focusin', playFocused);
        };
      })
      .catch(() => {});
    return () => {
      isStopped = true;
      clearTimeout(markHandled);
      stopListening();
      showTargets(remaining);
    };
  }, [element, targetsAre, engine]);
}

function isHtmlElement(node: Element): node is HTMLElement {
  return node instanceof HTMLElement;
}

/** The element a wrapper is: its own tag, its own attributes, the content as `children`. */
export function RevealOnView<Library>({
  as = 'div',
  targetsAre,
  engine,
  children,
  ...attributes
}: RevealOnViewProps & { targetsAre: 'self' | 'children'; engine: RevealEngine<Library> }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  useRevealOnView(element, targetsAre, engine);
  return createElement(as, { ...attributes, ref: setElement }, children);
}
