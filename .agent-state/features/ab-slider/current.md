# Current Unit: SL-3
## SL-3 `createSlider`, layout, state, events and destroy
Status: ready-for-checks
What was built: `createSlider(root, options)` returns a ready `Slider` with merged options, clamped `initialIndex`, bounded mode plus one warning for `loop` with `fillEdges`, roles/labels/classes (AS-41, AS-42), measure and inactive state, debounced resize watch, read-only state snapshot, typed events with removers, `refresh`, plugin hooks (`setup`, `afterSetup`, `update`, `resize`, `destroy`) and a `destroy` that restores every attribute, style and class. Movement is a placeholder jump (`slideTo`); SL-4 replaces it.
Changed files:
- packages/ab-slider/src/engine/Slider.ts - new: createSlider and the public types
- packages/ab-slider/src/engine/Layout.ts - new: DOM parts, roles, classes, measure, placement, restore
- packages/ab-slider/src/engine/Slider.test.ts - new, 18 tests (jsdom, sizes and ResizeObserver stubbed)
- packages/ab-slider/src/engine/Slider.constants.ts - `Labels` type, `SAVED_ATTRIBUTES`
- packages/ab-slider/src/engine/index.ts - exports `createSlider` and the types
- docs/modules/ab-slider/engine.md, docs/modules/MODULES.md - file rows
- apps/e2e/affected/answers.json - ignore entries for Slider.ts and Layout.ts
Behaviour to verify:
- `pnpm --filter @abyss/ab-slider test` - 48 pass (18 new); typecheck, lint, build pass
- `initialIndex` 99 on 5 slides selects 4; loop + fillEdges gives bounded and one warning
- after `destroy` the root HTML equals the HTML before create; second `destroy` does nothing; a new slider on the same root fires `change` once per change
- inactive when the root is widened, active again with the same index; resize debounced 200 ms, other-axis changes ignored; pending resize cancelled by `destroy`
- `refresh` keeps the selected slide element, clamps when it is gone
Security-relevant: none
Checks needed: qc-cli tier 1 (unit tests, typecheck, lint, module-index --check)
Risk: normal
Verification: format pass · build/type-check pass · unit tests pass (48) · docs docs/modules/ab-slider/engine.md · module docs pass
Proposed commit: |
  feat(ab-slider): add createSlider, layout, state and destroy

  createSlider returns a ready slider with merged options, roles and
  labels, inactive state, resize watch, events, refresh, plugin hooks
  and a destroy that restores the DOM. Movement is a jump until SL-4.
Deletions needing approval: none
Notes:
- Core has no `label` option; the root `aria-label` is left to the caller (React `label` prop sets it, AS-42). Root gets `tabindex="0"` (one tab stop).
- `ResizeObserver` is used when present; absent (old runtimes) means no resize watch.
- `slideNext`, `slidePrev`, `setDraggable`, plugin `slideTo`/`snapTo` takeover and GSAP registration belong to SL-4 to SL-6; `isKeyboardFocused` stays false until SL-7.
- Test map: answers.json ignore entries added (Q-AS8).
