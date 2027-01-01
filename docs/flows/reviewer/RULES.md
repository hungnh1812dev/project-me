# Reviewer: rules

Part of the [project spec](../../../SPEC.md). Flow `reviewer`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. Reviewers are read-only: a reviewer token reaches only routes marked `@ReviewerReadable()` with a read method or a GraphQL query, else `403 REVIEWER_READ_ONLY` before the permission check, the request schema and any database read; `status=draft` → 400; never a draft value; a content type the reviewer may not read answers the unknown-slug `404`, never `403` (RV-15) (D2, D30, RV-7, RV-8, RV-15, criterion 3).
2. For `public`, `guest` and `reviewer`, a read field list of `null` (on the wildcard `*` row or a type-specific row) covers every field except those with `sensitive: true`; only a field list that names the field, or a component holding it, makes it readable, and only a readable field may appear in a row condition of these roles, on save and at run time (D2).
3. While `REVIEWER_FEATURE_ENABLED` is not `true`, every reviewer route, the pass routes included, answers `404 REVIEWER_FEATURE_OFF` before any Turnstile call, cookie read or DB read, and reviewer tokens get 401 (D2a, criterion 20). _Not implemented for the owner routes:_ `GET /reviewer/sessions` and `PUT /reviewer/settings` authenticate and check the permission (database reads) before the switch is read, so a call without a session gets `401`, not `404`.
4. Keep the reviewer pass, token, seat and note values of the canonical "Reviewer session" row ([canonical-values.md](../../global/reference/canonical-values.md)): the pass is HttpOnly, Secure, SameSite=Strict, host-only, on the reviewer path only, stored only as its hash, never sliding, bound to the reviewer key; seats are counted under the advisory lock in the entry transaction; any pass refusal clears the cookie (D30, RV-3..RV-5).
5. The reviewer role holds `read` rows only, on the subjects RV-6 lists; the seed gives it none (D2, D30).
6. Each module that owns a reviewer-readable route answers reviewers a view built from an allowlist of keys, with placeholder media; opening a route to reviewers adds it to the reviewer response walk test (D30, RV-10..RV-12; ADR 0032 extension path).
7. Store the note only after the allowlist sanitiser; render it in cms-admin only through the read-only rich text, never as raw HTML (D13, RV-2, RV-14).
8. Audit the reviewer toggle (D15).
9. Move `last_active_at` only on the entry and on a request with a valid reviewer access token, never on the pass renewal; end an idle session with one conditional update (`ended_at` still empty, idle moment passed) and its `reviewer.idle_end` row in the same transaction, the token version bumped and the seat free at the idle moment; never end idle a session that already ended or whose pass expired first; take the idle length only from the named constant of the canonical row (D32, RV-16).

## Must never

1. Store reviewer data in content tables (D2).
2. Build a reviewer write sandbox in v1 (D2, [out of scope](../../../SPEC.md)).
3. Store a raw IP, or put the pass value, its hash, the IP or user agent HMAC or the reviewer key in an answer or a log line; of these the owner log shows only the user agent (RV-4, RV-14).

## Also follows

- [global/RULES.md](../../global/RULES.md): client IP and rate limits (D7); human check (D25); browser tokens and CSRF (D14); untrusted input (D28); richtext (D13).
- [apps/cms-api/RULES.md](../../apps/cms-api/RULES.md): field-level reads (D3).
- [apps/web/RULES.md](../../apps/web/RULES.md): no reviewer mode on web (D21).
