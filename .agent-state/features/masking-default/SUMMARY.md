# Summary - masking-default

Type: Break · Base: 0f10683d · Head: 98c77df2 · Branch: break/masking-default

## Overview
Sensitive fields are masked by default on type-specific read rows that have no field list. Public, guest and reviewer roles lose sensitive fields unless the owner opts in. A row condition on a sensitive field is refused on save and grants nothing when stored. The permission editor shows the default and lets the owner opt in.

## Sub-features
- MD-1: cms-api masks sensitive fields on a null type row for public, guest and reviewer.
- MD-2: cms-admin permission editor shows the sensitive default and the opt-in.
- MD-3: e2e specs cover the default on type-specific read rows and in the permission editor.

## Structure
- apps/cms-api: modules/access/domain (PermissionSet, PolicyEvaluator, SystemRoles) and their specs
- apps/cms-admin: features/access (FieldPicker, CellDetails, PermissionMatrix rules) and locales
- apps/e2e: SensitiveFieldDefault and SensitiveFieldDefaultEditor specs
- docs: flows access-admin and reviewer (SPEC, RULES), module docs access-control and cms-admin/access

## Commits
- a81b76ba (MD-1), 36fc8b9a (MD-2), 98c77df2 (MD-3, head)

## Resolved issues
None (major issues).

## Open items
- No migration of stored null type rows: owners name the fields after deploy.
- CV placeholders on page-cv-a, page-cv-b and cv-profile until the owner names the fields.
