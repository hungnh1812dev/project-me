# Agents setup

Repo-specific settings for the agents in `.claude`. The agents hold only general procedure and read this file when they start: they take the shared keys and their own entry under `agent_overrides`, and follow only those. An override changes what that agent does for one feature; a key it does not name keeps its shared value. A key set to `null` turns its feature off: the agent says it is off because the path is missing, and skips that step.

Paths are relative to the repo root. Managed by the manager; change a value here, not in the agents.

```yaml
status_dir: .agent-state
docs_dir: docs
e2e_dir: apps/e2e
local_env: .localEnv.agent
code_graph: graphify-out
module_index: docs/modules/MODULES.md

# session-gate limits (tokens). Changed 2026-12-18 by the user: context limit 150000 -> 250000.
session_context_limit: 250000
session_min_growth: 20000
session_checklist_limit: 40000

# Session breaks: 'on' = the manager stops for /clear at the limits above, at the board's `Breaks:` points and after a
# plan, checkpoint or feature. 'off' = it never stops for one, and the limits above are not used.
session_break: 'off'

# Commit question: 'on' = the manager asks before every commit. 'off' = it commits without asking once every other step
# of the commit gate passes. Pushing, deleting files and passing a checkpoint are always asked.
commit_ask: 'off'

# Model of each dispatch (haiku, sonnet, opus, fable). Jobs of each key: `.claude/agents/manager.md` "Models".
# The manager's own model is not here: it is the main session, so it comes from the front matter of
# `.claude/agents/manager.md` or from `claude --agent manager --model <model>`.
models:
  request-validator: sonnet
  planner: opus
  planner-small: sonnet
  core-builder: sonnet
  ui-builder: sonnet
  qc: sonnet
  security-qc: sonnet
  security-qc-final: opus
  failed-round: opus

# Test tiers each check may use, and its limits. Meaning of each key: `.claude/skills/test-tiers/SKILL.md` "Settings".
# The commands of each tier are in `<status_dir>/project.md`.
test_tiers:
  unit: [1, 2, 3]
  checkpoint: [1, 2, 3]
  feature: [1, 2]
  focus_specs_max: 8
  session_report_min: 35

test_map:
  map: apps/e2e/affected/spec-source-files.json
  declared: apps/e2e/affected/spec-declared-files.json
  exceptions: apps/e2e/affected/answers.json
  test_list: apps/e2e/affected/spec-flows.json
  tests_dir: apps/e2e/tests
  check: scripts/e2e-coverage/spec-source.mjs

agent_overrides:
  core-builder: { test_map: 'on' }
  ui-builder: { test_map: 'on' }
  qc: { test_map: 'on', test_list: 'on' }
  security-qc: { test_map: 'on' }
```

## Test map procedure

Applies to the `test_map` keys above. The map says which end-to-end tests run each source file, so a change can select the right tests.

Source files in scope: every created, changed or deleted source file under `apps/` and `packages/` that is not a test file.

- **New file**: add it under each test (a file in `tests_dir`, named exactly) that exercises the feature it belongs to. The `declared` file is an object: `test name -> [repo paths]`. Never invent a test name. If no test runs the file, record it in `exceptions` as `{"ignore": true, "note": "<reason>"}`, or as `{"full": true, "note": "<reason>"}` when every test loads it.
- **Changed file**: keep its entries right. If it no longer runs in a test, remove it from that test's list; drop a test entry that becomes empty. A change inside the file that keeps its runtime imports (logic, values, copy, exports) needs no entry and no coverage run. A new import of a repo file: add that file under each test that now runs it, unless every test that runs the importer already lists it (`docs/flows/affected-e2e/SPEC.md` AE-25).
- **Deleted file**: remove every entry for it from `declared` and `exceptions`.
- **New test** (a file in `tests_dir` you add): if `test_list` is on for you, add it to `test_list` with its flows.
- Entries in `declared` take effect when `map` is rebuilt, not before. Check the JSON files still parse, then run `node <check> --check`: it must print no `unjudged` file. Its output ends with `no coverage run needed`, with `coverage run: <run set>` and the two commands qc runs at the phase checkpoint (AE-26), or with `planner judgement needed (AE-27)` and the files to judge; a builder never starts a coverage run.
- Record each change under the **Test map** heading of your report.
