# Current Unit: SL-4
## SL-4 Move timeline, `slideTo` and the frame update
Status: ready-for-checks
What was built: `engine/Motion.ts` registers GSAP `Draggable`, `InertiaPlugin` and `CustomEase` once in a browser, owns the position (in slides) and one move timeline. `Slider.ts` now moves through it: `slideTo(index, { durationS })` (default 1 s, 0 jumps), `slideNext`, `slidePrev`; loop takes the shortest way round, bounded and `fillEdges` clamp; reduced motion makes every move a jump; each frame places the slides, updates index, offsets, edge classes, fires `change` and `move` (`moving`, one `idle`), then plugin `update`; plugin `slideTo` / `snapTo` returning `true` take the move over; `destroy` kills the timeline.
Changed files:
- packages/ab-slider/src/engine/Motion.ts - new: plugin registration, position, timeline, reduced-motion check
- packages/ab-slider/src/engine/Slider.ts - placeholder jump replaced by motion, frame update, `slideNext`/`slidePrev`
- packages/ab-slider/src/engine/Slider.constants.ts - `DEFAULT_SLIDE_DURATION_S`
- packages/ab-slider/src/engine/Position.rules.ts (+ test) - `indexAtPosition` (pure rule, so the frame update stays testable; not in the task file list)
- packages/ab-slider/src/engine/Slider.test.ts - 11 movement tests added; earlier tests use `durationS: 0`
- docs/modules/ab-slider/engine.md - Motion.ts row, Purpose
- apps/e2e/affected/answers.json - ignore entry for Motion.ts
Behaviour to verify:
- `pnpm --filter @abyss/ab-slider test` - 66 pass; typecheck, lint, build pass
- `slideTo(n, {durationS: 0})` sets index, one `change`; shortest path with 2, 3, 10 slides (0 to 9 of 10 moves one step back)
- bounded clamps and toggles `--at-start` / `--at-end`; `fillEdges` stops at `lastIndex`
- animated move: `change` per slide passed, `moving` frames then one `idle`; reduced motion gives one `idle` only
- plugin `slideTo` or `snapTo` returning `true` stops the engine move; plugin `update` once per frame
- after `destroy` no further `move` event and no tween left on the global timeline
Security-relevant: none
Checks needed: qc-cli tier 1 (unit tests, typecheck, lint, module-index --check)
Risk: normal
Verification: format pass · build/type-check pass · unit tests pass (66) · docs docs/modules/ab-slider/engine.md · module docs pass
Proposed commit: |
  feat(ab-slider): add move timeline, slideTo and the frame update

  Motion registers the GSAP plugins once and drives the position with
  one timeline. slideTo, slideNext and slidePrev take the shortest way
  in a loop, clamp when bounded and jump under reduced motion. Each
  frame updates state, edge classes, change, move and plugin update.
Deletions needing approval: none
Notes:
- Animated tests wait in real time (GSAP's ticker keeps the real timers); durations 0.1 to 0.2 s.
- Draggable and Inertia are registered but unused until SL-6; wheel, keys and `isKeyboardFocused` stay for SL-7.
- Test map: answers.json ignore entry for Motion.ts (Q-AS8). `spec-source.mjs --check` reports 20 files differing from the coverage run, the same count before this change (no coverage run yet).
