# Board - ab-slider
Source: `tasks/todo.md` (SL-1..SL-15) · Phases: `tasks/plan.md` "Feature ab-slider" · Base: f80d8597 · Branch: feature/ab-slider
Feature checks: pending
Type: Feature
Size: large - 15 tasks in 3 phases, a new package with four modules, a new dependency (`gsap`); no security gate, no schema or migration change
Breaks: after SL-4, after SL-7, after SL-10, after SL-13
Open risks: -

## Phase 1: Engine
Base: 30515bec · Phase checks: qc pending · security pending · Checkpoint: pending (CSLA: SL-1..SL-7)

| ID | Title | Scope | Status | Commit |
|---|---|---|---|---|
| SL-1 | Package scaffold and the four module roots | ui-builder | done | 068a3e23 |
| SL-2 | Position rules | ui-builder | done | 093c5633 |
| SL-3 | `createSlider`, layout, state, events and destroy | ui-builder | done | a11a2b1e |
| SL-4 | Move timeline, `slideTo` and the frame update | ui-builder | in-progress | - |
| SL-5 | Playground and the layout stylesheet | ui-builder | todo (after SL-4) | - |
| SL-6 | Drag and throw | ui-builder | todo (after SL-5) | - |
| SL-7 | Wheel, keys and keyboard focus | ui-builder | todo (after SL-6) | - |

## Phase 2: Effect plugins
Base: pending · Phase checks: qc pending · security pending · Checkpoint: pending (CSLB: SL-8..SL-10)

| ID | Title | Scope | Status | Commit |
|---|---|---|---|---|
| SL-8 | Slide style setters, Coverflow and Focus | ui-builder | todo (after SL-7) | - |
| SL-9 | Spring plugin | ui-builder | todo (after SL-8) | - |
| SL-10 | Stack and Top card plugins | ui-builder | todo (after SL-8) | - |

## Phase 3: React layer, controls and virtual slides
Base: pending · Phase checks: qc pending · security pending · Checkpoint: pending (CSLC: SL-11..SL-15)

| ID | Title | Scope | Status | Commit |
|---|---|---|---|---|
| SL-11 | `AbSlider` component and `useSliderState` | ui-builder | todo (after SL-7) | - |
| SL-12 | Autoplay timer, `useAutoplay` and the autoplay indicator | ui-builder | todo (after SL-11) | - |
| SL-13 | Dots, counter and the controls stylesheet | ui-builder | todo (after SL-12) | - |
| SL-14 | Progress rings | ui-builder | todo (after SL-13) | - |
| SL-15 | Virtual slides | ui-builder | todo (after SL-10, SL-14) | - |

## Direct requests

## Built
SL-1: new workspace package `@abyss/ab-slider` 0.1.0 with its four module roots, option and label defaults, a server-import test and module docs.
SL-2: pure position rules (wrap, clamp, shortest loop step, lastIndex, snap target, slide offsets, fill check) with 27 unit tests.
SL-3: `createSlider` with merged options, roles, labels, inactive state, resize watch, events, refresh, plugin hooks and a destroy that restores the DOM; movement is a placeholder jump until SL-4.

## Notes
- Checklist CSLA is in `tasks/plan.md` (25 rows, planner, uncommitted).
- Scope of every SL task is `ui-builder`, as the Scope line of each task in `tasks/todo.md` says.
