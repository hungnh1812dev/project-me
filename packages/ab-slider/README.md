# @abyss/ab-slider

Framework-free slider engine on GSAP, with effect plugins, a React component and controls. Private workspace package, own version (`0.1.0`).

## Entry points

| Import                        | What                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------- |
| `@abyss/ab-slider`            | The engine (`createSlider`) and the plugins; no React import                      |
| `@abyss/ab-slider/react`      | The React component, hooks and controls; a client module (`'use client'`)         |
| `@abyss/ab-slider/styles.css` | Layout and controls styles; colours come from `--ab-slider-*` properties (tokens) |

Modules (docs in `docs/modules/ab-slider/`): `engine`, `plugins`, `react`, `controls`.

## GSAP

`gsap` (public npm package, standard no-charge license) is a peer dependency; the first app that uses the slider adds it. The package uses the core, `Draggable`, `InertiaPlugin` and `CustomEase` only. No registry setting or token is needed. Importing an entry point touches no `window` or `document`; GSAP plugins register when the first slider is created in a browser.

## Commands

`pnpm --filter @abyss/ab-slider build | test | lint | typecheck | dev`.

`dev` serves the playground (`playground/`, Vite, port 5175) at `http://localhost:5175/playground/index.html`: one section per feature on plain markup, with previous, next and go-to buttons and a state readout. It is a local page: not in `files`, not built into `dist`, not published.
