# Summary - restore-audit-logs

Type: BugFixed · Branch: fixed/restore-audit-log-constants · Base: 86fe6a6d · Head: de85e81c

## Overview
Restored the audit-log work that the merge at 86fe6a6d had lost, taking the pre-merge code from 86fe6a6d^1 verbatim where it applied. Nine tasks, one phase, one commit per task.

## Sub-features
- Shared time and audit-log constants; audit-log retention config.
- Security-audit store, retention job and module wiring.
- Access: audit_logs not grantable (migration restored, not run in dev); reviewer route subject mark.
- Identity: signed reviewer token.
- Reviewer activity recording (middleware, service, pass controller).
- cms-admin permission matrix without audit_logs.
- Audit-log admin routes, app wiring, architecture guards, e2e endpoint map and specs, docs.

## Structure (changed by the feature commits)
- apps/cms-api: src/common, src/config, src/modules (access, audit-log-admin, identity, reviewer, security-audit), prisma migration `audit_logs_not_grantable`, test (architecture, integration).
- apps/cms-admin: src/configs locales, src/features/access.
- apps/e2e: playwright config, endpoint map, three specs.
- docs: deployments/configmaps.md, flows/security-audit, global reference capability map, modules (MODULES.md, access-control, cms-admin, cms-api).
- .agent-state: conventions-backend.md.

## Commits
- 1a2cb5d5 FX13-1 constants
- 1c4969bf FX13-2 retention config
- c3bfec35 FX13-3 security-audit store and job
- 6a584512 FX13-4 access
- b8e7a95a FX13-5 identity token
- 2f1e0f5c FX13-6 reviewer activity
- 04d2f58a FX13-7 cms-admin matrix
- 9795cb5b FX13-8 admin routes, wiring, docs
- de85e81c final-run fix (MediaAudioUpload spec)

## Open issues
None (major issues: none).
