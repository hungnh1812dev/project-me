# Summary - structure-cleanup

Type: Chore · Base: ef6a9878 · Head: 4ffab481 · Closed 2026-12-23

## Overview
Made the codebase easier to read and maintain by adding a structure check that keeps the code shape from getting worse, and by splitting oversized files, crowded folders and duplicated definitions in cms-admin, cms-api and web. Behaviour is unchanged; the SQL and GraphQL SDL output is byte-identical.

## Built (by sub-feature)
- Structure check: base-config command with five rules and a baseline that only shrinks; root `structure:check` wired into `lint`; a baseline in every TypeScript package (SC-1, SC-2).
- cms-admin: content types with one owner; each feature's entry in its API context; document edit, collection list, media library, audit logs, reviewer sessions, reset password and schema builder split under 300 lines (SC-3 to SC-7).
- web: BFF error codes defined once with a named response table (SC-8).
- cms-api: `cloneTree` functions renamed for what each copies; identity application services and access domain rules grouped into use-case folders; SQL generator, definition validator and GraphQL schema builder split by use case (SC-9 to SC-12).
- Fixes found during the checks: duplicate-export checker reports every copy; content-types catalog read shared with a 30 s stale time; list request always sends `pageSize`; e2e typecheck references restored and lint-clean; e2e test map refreshed from the full coverage run.

## Structure
- apps/cms-api/src: 120 files changed (SQL, validator and schema builder split; identity and access grouped by use case).
- apps/cms-admin/src: 76 files (feature entries, pages split, content types owner).
- apps/cms-api/test: 52 files (architecture guard paths).
- apps/web/src: 11 files (BFF error codes).
- Structure-check baselines: one `structure-check.json` in each of the seven TypeScript packages.
- Module docs: docs/modules for cms-admin, cms-api, web, base-config, e2e, graphql, access-control, core-schema, MODULES.md.

## Commits
Head 4ffab481. Feature commits (oldest first): 83c2459e, 07db2331, 46adf675, 917d636b, 3d8a0301, d9e5ce02, 2cf7973e, 60166c57, 70dba2ef, eb43beda, b145d45d, 8f8d908f, 9003ad94, 97c76752, d81d6700, 7b15cc8b, 9d9c3346, 9137dbe3, 48cdd0a6, c108ca33, e0547026, 0d897ae8, 99bc3f28, 4ffab481.

## Resolved issues
None (major issues).
