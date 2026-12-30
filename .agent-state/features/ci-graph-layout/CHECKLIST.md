# Checklist - CCGL
Base: b54ee87c · Updated: 2026-12-30 after CHECK tier=1 (feature)
Test scope: n/a (no runtime file of an app or the stack in the diff; gate set empty)

| ID | Description | Input | Expected output | Checker | Method | Source | Status | Note |
|---|---|---|---|---|---|---|---|---|
| CCGL-1 | Publish rule truth table passes | `bash .github/scripts/publish-gate.test.sh` | exit 0 | qc | T1 cli | planner | pass | 13 passed, 0 failed |
| CCGL-2 | Output true only for success; tag needs repo success; main ignores repo | test cases | as ADR 0039 | qc | T1 cli | planner | pass | cases: empty, skipped, cancelled, failure, repo failure/skipped; main repo=failure publishes |
| CCGL-3 | Neighbouring CI scripts still pass | pipeline-target, release-apps, affected tests | exit 0 | qc | T1 cli | planner | pass | 11, 12, 14 passed, 0 failed |
| CCGL-4 | Publish jobs need only publish-gate, keep identity | ci.yml | as planned | qc | T1 static | planner | pass | git diff: needs, always(), secrets inherit, permissions, id and name unchanged; all with: from publish-gate outputs |
| CCGL-5 | Gate wiring, unchanged jobs | ci.yml | as planned | qc | T1 static | planner | pass | needs [changes, repo, cms-api, cms-admin, web], if always(); diff touches no other job |
| CCGL-6 | Every output passed through | outputs list | none empty or renamed | qc | T1 static | planner | pass | 7 values + 3 matrix/version pairs all exist in changes outputs and map to _publish.yml inputs (should_push still compared to 'true') |
| CCGL-7 | Failed changes or cancelled run publishes nothing | script and test | all false | qc | T1 cli | planner | pass | test "changes failed (empty outputs)" and cancelled case give false. Note: the gate reads no changes.result, only its outputs (same as before the change) |
| CCGL-8 | Gate checkout read-only and minimal | publish-gate job | persist-credentials false, sparse | security-qc | T1 static | planner | pass | security-qc: sparse .github/scripts, persist-credentials false (pinned SHA), top-level permissions contents read, no job override; all ${{ }} values go through env (no script injection); script uses quoted vars, no eval; audit n/a |
| CCGL-9 | Valid YAML, correct expressions | ci.yml | parses; refs exist | qc | T1 static | planner | pass | Ruby YAML parses; every needs.* job and output exists |
| CCGL-10 | Docs describe the gate | ci-cd.md, ADR 0039 | agree with ci.yml | qc | T1 static | planner | pass | gate, script, stages in sections 1, 2, 4, 6, 7; B4 still listed. No literal text "four stages" (the diagram and ci.yml header show them) |
| CCGL-11 | Phase gate e2e set green on the full stack | Focus specs: none | scope empty | qc | T3 cli | planner | pass | scope empty: no runtime file in diff (b54ee87c..HEAD: .github scripts, ci.yml, two docs); no stack started |
