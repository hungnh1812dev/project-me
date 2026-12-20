# Summary - ab-slider

## Overview
New shared package `@abyss/ab-slider` (`packages/ab-slider`): a framework-light slider engine (loop or bounded, drag and throw, wheel, keys, reduced motion), effect plugins (coverflow, focus, spring, stack, top card, virtual slides), a React layer (`AbSlider`, `useSliderState`) and controls (dots, counter, autoplay, progress rings). Nothing in the repo imports it yet.

## Sub-features
- Engine: `createSlider` with position rules, GSAP move timeline, drag and throw, wheel and key input, destroy that restores the DOM.
- Plugins: slide style setters, Coverflow, Focus, Spring, Stack, Top card, Virtual slides.
- React: `AbSlider` component and `useSliderState` hook; `./react` entry is `'use client'`.
- Controls: `SliderDots`, `SliderCounter`, `useAutoplay` with `AutoplayIndicator` (Space toggles on keyboard focus), `SliderProgressRings`.
- Playground (dev only, not built): engine, plugin, React and control sections, including a vertical slider with controls.

## Structure
- `packages/ab-slider/src/engine`, `src/plugins`, `src/react`, `src/controls` (four modules, docs in `docs/modules/ab-slider/`).
- `packages/ab-slider/src/index.ts`, `src/React.entry.ts` (package entries), `playground/`, `test/`.
- `docs/flows/ab-slider/` (FLOW.md, SPEC.md); `docs/modules/module-roots.txt` and `MODULES.md` updated.

## Commits
Base `f80d8597` · Head `738a94a2`
- Phase 1 Engine: 068a3e23, 093c5633, a11a2b1e, 02ec82f9, 6c1aba3a, c5db2506, 0b8cf5e1
- Phase 2 Effect plugins: e3e68b20, 1edcdf51, 35cc7e3f
- Phase 3 React layer, controls and virtual slides: c660d705, 1d89d3da, facff232, b253ba28, b6e151cf, 22451b5e
- Specs and playground fixes: ed2840a5, 5512ec03, 6f4d48c6, 738a94a2

## Issues
Resolved during qc:
- CSLB-qc#1 Coverflow draws no rotation or scale (high, qc)
  - Problem: neighbours of the selected slide had no rotateY and no scale; only x/z/opacity showed.
  - Impact: Coverflow and any plugin using the rotate or scale setters looked flat.
  - Root cause: unit-less gsap quickSetters for rotation and scale are dropped from the transform once x or z is also set.
  - Fix applied: rotation setters use 'deg', scale setters an explicit empty unit in `SlideStyle.ts`.

## Checks
Feature checks: qc pass · security pass. Phase checkpoints CSLA, CSLB, CSLC passed.
