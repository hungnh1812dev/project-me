# Current Unit: SL-2
## SL-2 Position rules
Status: ready-for-checks
What was built: pure, layout-free position rules for the slider engine (wrap, clamp, shortest loop step, lastIndex and end position per mode, snap target with throw cap, slide offsets, fill check) and their tests. No DOM, no GSAP.
Changed files:
- packages/ab-slider/src/engine/Position.rules.ts - new rules
- packages/ab-slider/src/engine/Position.rules.test.ts - new, 27 tests
- docs/modules/ab-slider/engine.md, docs/modules/MODULES.md - file row, regenerated index
- apps/e2e/affected/answers.json - ignore entry for the new file
Behaviour to verify:
- `pnpm --filter @abyss/ab-slider test` - 30 pass (27 new); typecheck, lint pass
- Rules at the edges: wrap and clamp, shortest path with 2, 3, 10 slides, lastIndex with 1, 2.5, 4 in view, snap with and without fillEdges, offsets across the seam, fill check at exactly the margin
Security-relevant: none
Checks needed: qc-cli tier 1 (unit tests, typecheck, lint, module-index --check)
Risk: normal
Verification: format pass · build/type-check pass · unit tests pass (30) · docs docs/modules/ab-slider/engine.md · module docs pass
Proposed commit: |
  feat(ab-slider): add position rules

  Pure wrap, clamp, shortest loop path, lastIndex, snap target, slide
  offset and fill check rules with unit tests.
Deletions needing approval: none
Notes:
- Rules take positions in slides; `MoveMode` is `loop | bounded | fillEdges`; `snapTarget` takes `slidesInView` and `startPosition` so it can cap the throw and find the fillEdges end position. Not exported from engine/index.ts (SL-3 imports it by file).
- Test map: answers.json ignore entry added (Q-AS8).
