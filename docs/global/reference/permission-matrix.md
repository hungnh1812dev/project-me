---
summary: Roles, ranks and the seeded permission grants per subject and action
replaces:
---

# Permission matrix

Values only. Source of the seeded grants: `apps/cms-api/src/modules/access/domain/SystemRoles.entity.ts` (`SYSTEM_ROLES`). The rules that use these values are in [flows/access-admin/RULES.md](../../flows/access-admin/RULES.md) and [flows/reviewer/SPEC.md](../../flows/reviewer/SPEC.md) (RV-6). Update this file in the same change as the source.

## Roles

| Slug       | Name     | Rank | Assignable to an invited account      | Default rows at seed                      |
| ---------- | -------- | ---- | ------------------------------------- | ----------------------------------------- |
| `public`   | Public   | 0    | no (anonymous visitor)                | `*` read                                  |
| `guest`    | Guest    | 10   | yes                                   | `*` read                                  |
| `reviewer` | Reviewer | 20   | no (reviewer sessions only)           | none; the owner grants `read` only (RV-6) |
| `editor`   | Editor   | 30   | yes                                   | see matrix                                |
| `admin`    | Admin    | 40   | yes                                   | see matrix                                |
| `owner`    | Owner    | 100  | no (one account, made by owner setup) | none; holds every permission without rows |

Custom roles take ranks 11–39 (see [canonical-values.md](canonical-values.md)).

## Subjects and actions

Actions, in column order: `read`, `create`, `update`, `delete`, `publish`, `unpublish`.

`*` covers every content type except the owner-only types `page-cv-b` and `cv-profile`; those are reached by the owner only, or by a row that names the slug.

`—` = no default row (not granted). `n/a` = the action does not exist for that subject.

### Default grants

| Subject             | Action set                | public | guest | reviewer | editor | admin | owner          |
| ------------------- | ------------------------- | ------ | ----- | -------- | ------ | ----- | -------------- |
| `*` (content)       | read                      | ✓      | ✓     | —        | ✓      | ✓     | ✓              |
| `*` (content)       | create                    | —      | —     | —        | ✓      | ✓     | ✓              |
| `*` (content)       | update                    | —      | —     | —        | ✓      | ✓     | ✓              |
| `*` (content)       | delete                    | —      | —     | —        | —      | ✓     | ✓              |
| `*` (content)       | publish                   | —      | —     | —        | ✓      | ✓     | ✓              |
| `*` (content)       | unpublish                 | —      | —     | —        | ✓      | ✓     | ✓              |
| `media`             | read                      | —      | —     | — ¹      | ✓      | ✓     | ✓              |
| `media`             | create                    | —      | —     | — ¹      | ✓      | ✓     | ✓              |
| `media`             | update                    | —      | —     | — ¹      | ✓      | ✓     | ✓              |
| `media`             | delete                    | —      | —     | — ¹      | —      | ✓     | ✓              |
| `accounts`          | read/create/update/delete | —      | —     | — ¹      | —      | ✓     | ✓              |
| `roles`             | read/create/update/delete | —      | —     | — ¹      | —      | ✓     | ✓              |
| `api_tokens`        | read/create/update/delete | —      | —     | n/a      | —      | ✓     | ✓              |
| `reviewer_settings` | read, update              | —      | —     | n/a      | —      | —     | ✓              |
| `backups`           | read                      | —      | —     | — ¹      | —      | —     | ✓              |
| `activity_stats`    | read                      | —      | —     | — ¹      | —      | —     | ✓              |
| `audit_logs`        | not grantable             | n/a    | n/a   | n/a      | n/a    | n/a   | ✓ (owner only) |

¹ The reviewer role may hold `read` only, on `*`, a content type, `media`, `roles`, `accounts`, `backups` and `activity_stats`, when the owner grants it (RV-6). A write action, or any action on `api_tokens`, `audit_logs` or `reviewer_settings`, is refused with `400`.

The owner row reads "✓" because the evaluator grants every action on known subjects without stored rows.

## Grant shape

- Seeded rows carry all fields (`readableFields` and `writableFields` `null`) and no conditions.
- `read` rows of `public`, `guest` and `reviewer` without a field list leave out `sensitive` fields (D2).
- Condition DSL: `eq`, `ne`, `in`; values `$actor.id` and `$actor.roleRank` (see [data-model.md](data-model.md) §8.3).

## Management rule

An account can manage another account, assign a role, or edit a role's permissions only when the target rank is lower than the actor's rank. Only one account holds `owner`. System roles' slug and rank never change.
