# Agents setup

Paths the agents in `.claude` use. Agents read a key from this file and never use a path written into their own text. A key set to `null` turns its feature off: the agent says it is off because the path is missing, and skips that step.

Paths are relative to the repo root. Managed by the manager; change a value here, not in the agents.

```yaml
status_dir: .agent-state
docs_dir: docs
e2e_dir: apps/e2e
local_env: .localEnv.agent
code_graph: graphify-out
module_index: docs/modules/MODULES.md
```
