---
summary: Every form and input field of cms-admin and web, the routes it reaches, its request schema, caps and sinks (D28 point 6)
replaces:
---

# Input inventory

Part of the [project spec](../../../SPEC.md). Reference: definitions and values only; the rules that use them are in [RULES.md](../RULES.md) "Untrusted input (D28)". Cap values are in [canonical-values.md](canonical-values.md) "Input caps"; this file names caps by constant only.

One row per input field. `Route` is the cms-api route (and the web BFF route before it, for web). `Schema` is the request schema that checks it. `Sinks`: `sql`, `html`, `link`, `email`, `log`, `file`, `none`. `Probe`: the probe set covers the route (`yes` / `no`). Rows are filled by the audit of feature `input-hardening`; a new form or route adds its rows (D28 point 6).

## cms-admin

| Screen                                                        | Field | Route | Schema | Caps | Sinks | Probe |
| ------------------------------------------------------------- | ----- | ----- | ------ | ---- | ----- | ----- |
| `/login`                                                      | -     | -     | -      | -    | -     | -     |
| `/setup`                                                      | -     | -     | -      | -    | -     | -     |
| `/reset-password`                                             | -     | -     | -      | -    | -     | -     |
| `/set-password`                                               | -     | -     | -      | -    | -     | -     |
| `/settings/password`                                          | -     | -     | -      | -    | -     | -     |
| `/settings/security`                                          | -     | -     | -      | -    | -     | -     |
| `/accounts`                                                   | -     | -     | -      | -    | -     | -     |
| `/roles`, `/roles/:roleId`                                    | -     | -     | -      | -    | -     | -     |
| `/api-tokens`                                                 | -     | -     | -      | -    | -     | -     |
| collection list (search, filter, sort, bulk)                  | -     | -     | -      | -    | -     | -     |
| document edit (every field type)                              | -     | -     | -      | -    | -     | -     |
| `/media` (search, filters, upload, replace, alt text)         | -     | -     | -      | -    | -     | -     |
| schema builder (type keys, fields, import, save, Open schema) | -     | -     | -      | -    | -     | -     |
| `/backups`                                                    | -     | -     | -      | -    | -     | -     |
| `/reviewer`                                                   | -     | -     | -      | -    | -     | -     |

## web

| Screen                            | Field | Route | Schema | Caps | Sinks | Probe |
| --------------------------------- | ----- | ----- | ------ | ---- | ----- | ----- |
| sign-in dialog (both steps)       | -     | -     | -      | -    | -     | -     |
| `/cv/{documentId}` (path segment) | -     | -     | -      | -    | -     | -     |
