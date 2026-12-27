# Schema builder: rules

Part of the [project spec](../../../SPEC.md). Flow `schema-builder`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. The validate, save, delete and schema file routes are owner only as a hard rule (`requireOwnerActor`) that no role grant can open; `no-store`; throttled per actor (SB-10, SB-16, SB-18, SB-21, D24).
2. Check definitions only with the validator content-engine exports; a new definition rule is added there, never in cms-admin or in the content-types module (D24).
3. Return only the errors whose path lies in the submitted definition; never echo another type's definition or its paths (SB-10).
4. Add a field type to the palette as one registry entry (SB-4).
5. The slug `schema-save` stays reserved (SB-16). The save and the schema file read build their file path only from a slug matching the `slug` pattern and check that the path resolves inside the schema folder (SB-21); it plans and writes with the generation code `content:generate` and `graphql:print-schema` use, never a copy of it (SB-18).
6. A confirmed destructive save or delete that writes a migration file (CM-17) writes one `-- Discards` or `-- Kept` line per change naming the owner's actor id and the date; without a file, `snapshot.json` `kept` and the log line are the record; the decision whether data may be kept (`schemaOnlyAllowed`) is cms-api's, never cms-admin's (SB-18, SB-22).
7. A save is all or nothing: on any failure every file it touched returns to its content before the save; error bodies of the save and the file routes hold no file-system path or message (SB-18, SB-21).

## Must never

1. Write a file while the save switch is off, or outside `content/schemas/<slug>/schema.json` (and its folder in `create` mode or on a delete, SB-24), the next file of `content/migrations/` with `snapshot.json`, and `content/schema.graphql` (SB-15, SB-18).
2. Run a migration or DDL, change the loaded registry, or write a database row or audit entry from this flow (D24, D10, D19).
3. Save a destructive change the owner has not confirmed target by target for the current plan, keep data (`schema-only`) for a change other than a dropped column or table, or save while the schema folder already differs from the last snapshot (SB-18, SB-22, CM-16).
4. Start cms-api with the save switch on under `NODE_ENV` `production` (SB-15).
5. Enable export or save for a tree whose last validation is missing, failed or older than the tree (SB-12).
6. Use `@dnd-kit` outside cms-admin (D24).
7. Serve the schema file routes while the save switch is off, or read through them anything but the `schema.json` files of the schema folder's type folders (SB-21).

## Also follows

- [content-modeling/RULES.md](../content-modeling/RULES.md): identifiers, depth and destructive changes (what the exported file must meet).
- [global/RULES.md](../../global/RULES.md): boundaries, constants and literals, client IP and rate limits (D7).
- [apps/cms-admin/RULES.md](../../apps/cms-admin/RULES.md): layers and feature order, tokens and requests, CSP (D17), look, buttons and feedback (D23).
- [apps/cms-api/RULES.md](../../apps/cms-api/RULES.md): module directions and layers (the content-types module calls content-engine only through its `index.ts`), API headers (D17).
