---
flow: access-admin
replaces: D6, §14 Q2, §14 Q7, §14 Q8, §14 Q9, §14 Q11, §14 Q12, §14 Q13
summary: Accounts and invitations, roles and the permission matrix, API tokens
---

# Access administration: spec

Part of the [project spec](../../../SPEC.md). Flow `access-admin`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

Admins and the owner invite accounts, enable and disable them, revoke their sessions, create custom roles, edit a role's permissions in the permission matrix (subjects: the content type catalog and the system subjects), and create, update and revoke API tokens. There is no self-registration (Q2): people get accounts by invitation; the other accounts are the first owner ([owner setup](../owner-setup/FLOW.md)), reviewer pass accounts ([reviewer](../reviewer/FLOW.md)) and the smoke-stack `seed:account` CLI. Every action follows the rank rule (D6); API tokens follow D5; permission rows may carry conditions in the DSL of [data-model.md](../../global/reference/data-model.md) §8.3.

Endpoints: [api-contract.md](../../global/reference/api-contract.md) rows "Accounts", "Roles", "API tokens", "Content types". Values (ranks, custom rank range, actions): [canonical-values.md](../../global/reference/canonical-values.md).

## Requirements

D5, D6 and the conditions DSL (§8.3), plus the decisions below. New requirements of this flow go here with ids `AA-<n>`.

- **AA-1 Sensitive fields in the permission editor.** On the permission matrix of the `public`, `guest` or `reviewer` role, the readable field choice of a content type's `read` cell shows what D2 gives that role: the all-fields choice reads "All fields except sensitive" and stays stored as no field list (`null`); choosing fields starts from every non-sensitive field already ticked (a component that holds a sensitive field shows its other fields ticked), so the owner opts a sensitive field in by ticking it, and each sensitive field keeps its "Sensitive" badge. A newly granted `read` cell of these roles starts on "All fields except sensitive". Other roles, the writable field choices and the API token scope editor are unchanged.
- **AA-2 Own role rows in `GET /auth/me` (cms-api `identity`; high-risk path, security gate; feature `content-read-api`, user 2026-12-20, Q-CRA1 option A, Q-CRA2, D36).** For a signed-in account, `GET /auth/me` adds `rolePermissions`: the rows of the caller's own role, each `{ subject, action, writableFields }` (`writableFields` a list of field names or `null`, as in the role's rows of `GET /roles`), and nothing about any other role. The owner gets `rolePermissions: []` (cms-admin treats the owner role as holding everything, as today). The key is additive; every other key of the answer is unchanged, including `permissions`, the `subject:action` list the web sign-in check (PS-10) and the cms-admin profile page read (Q-CRA2, user 2026-12-20: a new key rather than a new shape of `permissions`, so neither reader changes). It carries no row id, role id, condition, readable field list or rank (only what the caller's own access hint uses). A reviewer's reduced view (RV-10) is unchanged and gets no `rolePermissions`; a request with an API token answers as today. The rows are read from the same store the permission guard reads, in the same request, so the answer is never older than the request; cms-api still checks every request, so the list is a UI hint only. Who reads it: cms-admin ADM-15.

## Acceptance

Global success criteria of this flow ([ACCEPTANCE.md](../../global/ACCEPTANCE.md)): 2, 6, 7, 11.

AA-2 (feature `content-read-api`):

1. `GET /auth/me` of an editor answers its role's rows as `rolePermissions` (`subject`, `action`, `writableFields` only) and every key it answered before, `permissions` unchanged; the owner gets `rolePermissions: []`; a reviewer's answer is the RV-10 view with no `rolePermissions`.
2. No answer of `GET /auth/me` names another role, a role or row id, a condition or a readable field list; after the caller's role is changed, the next `GET /auth/me` answers the new rows.

## Decisions

**D6 Role hierarchy (C7).** Manage an account, assign a role or edit a role's permissions only when target rank < actor rank. No "created by me" exception. System roles' slug and rank are immutable. Only one account can hold `owner`.

| #   | Question                                                                                                     | Recommendation                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Q2  | Confirm self-registration is removed in v1 (invite-only)?                                                    | Yes                                                                                                                         |
| Q7  | Re-enabling a disabled account: which status does it get?                                                    | `active` if it has a password, else `invited` (an invitee disabled before setting a password can still use the invite flow) |
| Q8  | Which permission may resend an invite?                                                                       | `accounts:create` (it issues an invitation, like invite); D6 rank rule applies                                              |
| Q9  | Invite throttle values (invite + resend share one counter)?                                                  | 10 / hour per actor and 20 / hour per IP, in-memory like the other limits                                                   |
| Q11 | Paginate `GET /roles` too? The invite role picker, the matrix and the caller-access hint need the full list. | No: full list, custom roles capped at 50 (`409 ROLE_LIMIT_REACHED`)                                                         |
| Q12 | Filters or search on the accounts list now?                                                                  | None in v1 (few accounts); add `status` filter later if needed                                                              |
| Q13 | Confirm dialogs for Enable and Resend invite in the admin UI?                                                | None (both reversible, no data loss); keep the confirm on Disable                                                           |

## Out of scope

SSO and self-registration ([out of scope](../../../SPEC.md)).

## Open questions

None.
