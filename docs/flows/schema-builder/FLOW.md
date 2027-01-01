---
flow: schema-builder
modules: apps/cms-api/src/modules/content-types, apps/cms-api/src/modules/content-engine, apps/cms-api/src/modules/graphql, apps/cms-api/src/config, apps/cms-api/src/modules/access, apps/cms-admin/src/features/content-types, apps/cms-admin/src/components, apps/cms-admin/src/views/schema-builder
---

# Schema builder: flow

Part of the [project spec](../../../SPEC.md). Flow `schema-builder`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Actors

- **Owner** (as developer): the only actor; no role grant opens this flow (SB-1).
- **cms-api**: validates the definition against the registered types (SB-10); with the save switch on, lists and reads the schema folder's files (SB-21) and writes the schema file, its migration and the SDL into the working copy (SB-15..SB-18).
- **Init container**: applies a saved type's migration on the next deploy ([content-modeling](../content-modeling/FLOW.md) step 5).

## Steps

1. The owner opens `/schema-builder` from the System settings menu (SB-1).
2. The owner starts a new content type or imports an existing schema file (SB-2, SB-3); with the save switch on, the owner may instead open a type from the schema folder, which cms-admin lists and reads through `GET /content-types/schema-save/files` (SB-20, SB-21).
3. The owner drops field types from the palette onto the canvas, moves and nests them (up to 3 component levels) and sets their keys in the field properties popup (SB-4..SB-8).
4. After each pause, cms-admin sends the definition to `POST /content-types/validate` and marks the errors on the canvas and in the list (SB-9..SB-11).
5. With no errors, the owner copies or downloads `<slug>.json` (SB-12) and sees the next steps (SB-14).
6. The developer saves the file as `apps/cms-api/content/schemas/<slug>/schema.json` (CM-15) and continues with [content-modeling](../content-modeling/FLOW.md) step 2.

With the save switch on (SB-15), steps 5 and 6 become:

5. With no errors, the owner chooses "Save to schema folder" and confirms (SB-17).
6. cms-api checks the definition and the folder, plans the migration and writes the schema file, the migration with its snapshot and the SDL, all or nothing (SB-18). When the plan deletes fields or changes a type, nothing is written until the owner confirms in the destructive confirmation, choosing "Delete now" or "Delete from schema only", and the page saves again with that choice (SB-22). The page lists them and the next steps (SB-14) and keeps the type open in `update` mode, so further edits are saved over the same file (SB-17).
7. On the dev stack, `pnpm dev:stack` applies the migration and restarts cms-api (SB-19); for a deploy the developer reviews, commits and continues with [content-modeling](../content-modeling/FLOW.md) step 4.

```mermaid
sequenceDiagram
  actor O as Owner
  participant UI as cms-admin /schema-builder
  participant API as cms-api content-types
  participant CE as content-engine validator + registry
  O->>UI: new type, or import <slug>.json
  opt save switch on: open from the schema folder
    O->>UI: Open schema
    UI->>API: GET /content-types/schema-save/files, then /files/<slug>
    API-->>UI: 200 schemas, 200 slug, json (file text)
    UI-->>O: tree loaded, mode update, slug read only
  end
  loop each edit (debounced)
    O->>UI: drag, drop, move, set keys
    UI->>API: POST /content-types/validate (definition, mode)
    API->>CE: validate with every registered definition
    API-->>UI: 200 valid, errors (submitted definition only)
    UI-->>O: error markers, error list
  end
  alt export
    O->>UI: Copy JSON / Download
    UI-->>O: <slug>.json
    Note over O: save as content/schemas/<slug>/schema.json, then content:generate (content-modeling)
  else save switch on
    O->>UI: Save to schema folder, confirm
    UI->>API: POST /content-types/schema-save (definition, mode)
    API->>CE: validate with the schema folder, plan the migration
    opt plan has destructive changes
      API-->>UI: 409 SCHEMA_SAVE_DESTRUCTIVE (changes, schemaOnlyAllowed)
      O->>UI: Delete now / Delete from schema only
      UI->>API: POST /content-types/schema-save (definition, mode, destructive)
      API->>CE: plan again, check the confirmed targets
    end
    API->>API: write <slug>/schema.json, migration + snapshot, schema.graphql (all or nothing)
    API-->>UI: 200 files, migration
    UI-->>O: files written, next steps
    Note over O: dev stack: pnpm dev:stack, deploy: commit, build, init container
  end
```

To delete an opened or saved type (save switch on), the owner chooses "Delete content type"; cms-api answers the list of tables to drop (`409 SCHEMA_SAVE_DESTRUCTIVE` from `POST /content-types/schema-save/delete`), and after "Delete now" or "Delete from schema only" removes the type's folder and writes the migration, snapshot and SDL (SB-23, SB-24).

### Delete a content type

```mermaid
flowchart TD
  del([Delete content type]) --> plan["POST /content-types/schema-save/delete { slug }"]
  plan --> ask["409 SCHEMA_SAVE_DESTRUCTIVE: tables to drop"]
  ask --> choice{owner confirms?}
  choice -- no --> none([nothing changes])
  choice -- Delete now --> apply["same call with action apply"]
  choice -- Delete from schema only --> keep["same call with action schema-only"]
  apply --> drop[remove the folder, migration drops the tables, SDL]
  keep --> kept[remove the folder, snapshot keeps the tables, SDL]
```

## Modules in this flow

<!-- flow-modules:start (generated by .claude/bin/module-index from `modules:`; edit only the Role column) -->
<!-- prettier-ignore-start -->

| Module | Role in this flow | Doc |
|---|---|---|
| `apps/cms-api/src/modules/content-types` | Serves `POST /content-types/validate` (SB-10), the save routes (SB-16, SB-18) and the schema file routes (SB-21) | [content-types.md](../../modules/cms-api/content-types.md) |
| `apps/cms-api/src/modules/content-engine` | Owns the definition validator, the registry the endpoint checks against, the migration planning and files the save reuses, and the schema-folder reads behind the file routes (SB-21) | [content-engine.md](../../modules/cms-api/content-engine.md) |
| `apps/cms-api/src/modules/graphql` | Renders the SDL a save writes to `content/schema.graphql`, with the code `graphql:print-schema` runs (SB-18) | [graphql.md](../../modules/graphql.md) |
| `apps/cms-api/src/config` | The save switch `SCHEMA_SAVE_ENABLED` and its production guard (SB-15) | [config.md](../../modules/cms-api/config.md) |
| `apps/cms-api/src/modules/access` | `requireOwnerActor`, the hard owner rule of the endpoint | [access-control.md](../../modules/access-control.md) |
| `apps/cms-admin/src/features/content-types` | Client of the validate, save and schema file endpoints | [content-types.md](../../modules/cms-admin/content-types.md) |
| `apps/cms-admin/src/components` | Side menu item (owner only) | [components.md](../../modules/cms-admin/components.md) |
| `apps/cms-admin/src/views/schema-builder` | The `/schema-builder` page: canvas, field properties popup, live check, JSON export, open from the schema folder, save and delete (SB-1..SB-25) | [schema-builder.md](../../modules/cms-admin/schema-builder.md) |

<!-- prettier-ignore-end -->
<!-- flow-modules:end -->
