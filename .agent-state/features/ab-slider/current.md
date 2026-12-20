# Current Unit: SL-1
## SL-1 Package scaffold and the four module roots
Status: ready-for-checks
What was built: workspace package `@abyss/ab-slider` 0.1.0 (two entries `.` and `./react`, `styles.css`), configs copied from form-commons, four empty module folders with `index.ts`, `engine/Slider.constants.ts` (AS-41 class names, 8 px drag threshold, 200 ms resize debounce, AS-9 defaults, `DEFAULT_LABELS`), server-import test, four module docs and roots.
Changed files:
- packages/ab-slider/ (package.json, tsup.config.ts, tsconfig.json, vitest.config.ts, eslint.config.mjs, oxlint.config.ts, .prettierrc.cjs, README.md, src/**, test/ServerImport.test.ts, test/Vitest.setup.ts) - new
- pnpm-lock.yaml - gsap 3.15.1 and the package's dev dependencies
- docs/modules/module-roots.txt, docs/modules/ab-slider/{engine,plugins,react,controls}.md, docs/modules/MODULES.md, docs/flows/ab-slider/FLOW.md (generated module table) - four roots and docs
- apps/e2e/affected/answers.json - 16 ignore entries for the package's non-test files
Behaviour to verify:
- `pnpm --filter @abyss/ab-slider build` - dist has index.js, react.js starting with 'use client', .d.ts, styles.css (empty until CSS files land in SL-3/SL-13)
- test (3), typecheck, lint pass; `pnpm lint` at root passes
- `grep -rn referrence packages/ab-slider` prints nothing
Security-relevant: none (new dev dependency gsap 3.15.1 from the public registry; no .npmrc)
Checks needed: qc-cli tier 1 (build, test, typecheck, lint, module-index --check)
Risk: normal
Verification: format pass · build/type-check pass · unit tests pass (3) · docs module docs · module docs pass
Proposed commit: |
  feat(ab-slider): add package scaffold and module roots

  New workspace package @abyss/ab-slider with the engine, plugins, react
  and controls module folders, option and label defaults, a server-import
  test and module docs.
Deletions needing approval: none
Notes:
- Deviations: "banner 'use client'" is written into dist/react.js by tsup `onSuccess` (tsup has no per-entry banner). `dist/styles.css` joins the CSS files that exist (none yet). Throw resistance default 150 (reference DECEL). Constants file also exports SLIDER_ALIGNS/SLIDER_DIRECTIONS for the later types. Prettier plugins (ianvs, tailwind) kept as devDeps because base-config prettier needs them (same as form-commons). `Vitest.setup.ts` added for jest-dom/cleanup.
- Test map: answers.json entries added (ignore, Q-AS8); `spec-source.mjs --check` still prints "new" for them because the map only rebuilds from a coverage run, and it already printed unrelated changed files before this task; JSON parses.
- Naming: `entry` word (React.entry.ts) is added to project-structure.md by the planner's note, not done here.
