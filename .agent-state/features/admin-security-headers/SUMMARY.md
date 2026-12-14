# admin-security-headers - summary

Type: Feature · Size: small · Branch: feature/admin-security-headers · Base: edb5bc34 · Head: 169ce8c0

## Goal
cms-admin sends `Permissions-Policy` and `X-Frame-Options: DENY` with the same values web already sends (D17, amended for cms-admin).

## Built
- ASH-1: cms-admin nginx sends Permissions-Policy and X-Frame-Options (727dafad)
- ASH-2: smoke stack checks both headers on web and cms-admin (2b10d748)
- E2E: CvPage status-card assertions wait longer, removing a flaky failure under shard load (169ce8c0)

## Changes
- apps/cms-admin/nginx/: security-headers template gets the two header lines; nginx test script checks them
- scripts/smoke/ and scripts/lib/: smoke headers section and expected values include both names
- apps/cms-admin/README.md: documents both headers
- apps/e2e/tests/CvPage.e2e.spec.ts: longer timeout on the status card

## Commits
- edb5bc34 docs(global): amend D17 with cms-admin frame and permissions headers
- 727dafad feat(cms-admin): send Permissions-Policy and X-Frame-Options
- 2b10d748 test(smoke): check Permissions-Policy and X-Frame-Options on web and admin
- 169ce8c0 test(e2e): wait longer for the CvPage status card

## Resolved issues
None (major issues).

## Checks
Checkpoint ASH-A passed (qc and security pass). Feature final run passed; one flaky finding closed after 3 reruns.
