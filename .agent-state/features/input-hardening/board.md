# Board - input-hardening
Source: tasks/todo.md · Phases: tasks/plan.md "Feature input-hardening" · Base: c012015b
Feature checks: qc pending · security pending · Checklist: CHECKLIST.md
Decisions: Q-IH1..Q-IH4 as recommended (user 2027-01-01)
Open risks: `App.setup.ts` is mapped as full suite, so e2e:affected cannot narrow the gate set

## Phase 1: Request boundary
Base: c012015b · Phase checks: qc pass · security pass · Checkpoint: passed 2027-01-01
Checkpoints: CIH-A passed 2027-01-01 (checklists/CIH-A.md)

| ID | Title | Scope | Status | Commit |
|---|---|---|---|---|
| IH-1 | Body caps set by cms-api | core-builder | done | 61a0710d |
| IH-2 | One check for characters the database cannot hold | core-builder | done | 61181e46 |

## Phase 2: Content value caps
Base: 1fbefeb2 · Phase checks: qc pass · security pass · Checkpoint: passed 2027-01-02
Checkpoints: CIH-B passed 2027-01-02 (checklists/CIH-B.md)

| ID | Title | Scope | Status | Commit |
|---|---|---|---|---|
| IH-3 | Value caps in the field type registry | core-builder | done | deb2e985 |
| IH-4 | The document form shows the caps | ui-builder | done | 8651ab3d |

## Phase 3: Probe set and inventory
Base: 8651ab3d · Phase checks: qc pass · security pass · Checkpoint: passed 2027-01-02
Checkpoints: CIH-C passed 2027-01-02 (checklists/CIH-C.md)

| ID | Title | Scope | Status | Commit |
|---|---|---|---|---|
| IH-5 | The probe set | core-builder | done | 69211cb5 |
| IH-6 | Fill the input inventory | core-builder | done | 7ac34ea4 |
