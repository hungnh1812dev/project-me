---
flow: content-modeling
replaces: D10
summary: Content type JSON schemas to generated SQL migrations in the content schema, the registry and the GraphQL SDL
---

# Content modeling: spec

Part of the [project spec](../../../SPEC.md). Flow `content-modeling`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

A developer adds or changes a content type as a JSON schema in `apps/cms-api/content/schemas/`, generates the SQL migration and the GraphQL SDL, reviews and commits them, and the deploy applies them with `deploy:migrate`. At runtime the content registry resolves every slug before any SQL. The full decision is D10 in Decisions below; the table shapes are in [data-model.md](../../global/reference/data-model.md) §8.2.

Commands: [stack-and-commands.md](../../global/reference/stack-and-commands.md) (`content:generate`, `content:migrate`).

## Requirements

D10 (Decisions below) and §8.2 of [data-model.md](../../global/reference/data-model.md). New requirements of this flow go here with ids `CM-<n>`.

### Field metadata and component names (feature `cv-page-schema`, ADR 0019, user 2026-11-05)

The schema format of the content type files (`apps/cms-api/content/schemas/<slug>/schema.json`, CM-15) as changed on 2026-11-05 in the `cv-page` type (since removed, Q-PS7 in [public-site](../public-site/SPEC.md)) is the target format: cms-api and cms-admin support it, it is not reverted.

- **CM-1 Text types.** `text` is short text (one line). `string` is long plain text (several lines). Both store in a `text` column, filter as condition kind `string` and mask as `"***"`, so switching a field between them is a comment-only migration (no DDL). There is no alias: an existing schema field that holds a short value is changed from `string` to `text`.
- **CM-2 `name` is the API key.** A field's `name` is its key in stored trees, REST and GraphQL responses, its GraphQL field name and its permission field path (`experiences.company`), and the source of its column name (snake_case). Nothing else changes these.
- **CM-3 `component` value.** Every `type: "component"` field has a `component` value (a missing one is `schema.invalid`); any other field with one is `schema.invalid`. Its snake_case form follows the identifier rules (`identifier.invalid`, `identifier.reserved`, path `fields[i].component`). Two sibling component fields with the same value collide (`identifier.collision`). A component field's `name` is not a table or column segment (CM-4), so it may be a Postgres reserved word (`references`); only its `component` value and every non-component field name are checked against that list. The `identifier.invalid` rule, the engine-owned names and the sibling collision still apply to it.
- **CM-4 Component table names.** A component table is named `<root table>__<component lv1>[__<lv2>[__<lv3>]]` from the `component` values of the path, never from the field names: field `skills` with `component: "skill"` in `cv-page` is table `cv_page__skill`. Index, constraint and foreign key names keep their suffixes and follow the table name. Depth (3) and length (63 bytes) limits are unchanged.
- **CM-5 Table renames keep data.** When a component table's name changes while its field path (the dotted API names from the root, e.g. `experiences.roles.projects`) stays the same, `content:generate` writes a rename (table, primary key, parent foreign key, parent index, media foreign keys), parent before child, then the usual column diff. A rename is not destructive. When both the `name` and the `component` value of a field change in one migration there is no rename: the table is dropped and created (destructive, D10).
- **CM-6 Old snapshots.** When `snapshot.json` is read, a component field with no `component` value gets `component = name` (only there; source schemas never get this fallback), so the existing tables pair with their new names. The next written snapshot carries `component` everywhere. Existing component tables (`resume`, `header`, `cv_page`) are moved to the new names by the generated migration.
- **CM-7 GraphQL component type names** follow the component path in PascalCase: `CvPage_Experience_Role_Project`. GraphQL field names do not change. The printed SDL is committed (D18).
- **CM-8 `displayName`** (optional, on every field, components included) is the admin label: 1-60 code points, no control characters, no leading or trailing space (else `display_name.invalid`, path `fields[i].displayName`). It is metadata only (comment-only migration). `GET /content-types` field views carry it only when the schema sets it.
- **CM-9 `width`** (optional, on non-component fields only; on a component field: `schema.invalid`) takes `1/3`, `1/2` or `full` ([canonical-values.md](../../global/reference/canonical-values.md) "Field widths"); any other value (`""`, `50%`) is `schema.invalid`. It is metadata only. `GET /content-types` field views always carry the resolved `width` (cms-api applies the default `full`).
- **CM-10 Schemas moved to the format.** `cv-page.json` uses `text`, `component` values, `width` as fractions (`50%` becomes `1/2`) and `repositoryLink` (the uncommitted `responsitoryLink` is a typo; no committed migration ever created that column, so no data moves). `resume.json`, `header.json`, `cv-contact.json` and `profile.json` change every short `string` field to `text` and give each component field a `component` value (Q-CPS4). One generated migration (`0006`) and the printed SDL hold the change; its destructive parts in `cv_page` need `--allow-destructive` and the data-migration note (Q-CPS3).

### Field default values (feature `schema-builder-fields` phase 2, user 2026-11-18, Q-TID3..Q-TID5)

- **CM-11 `default`.** Optional on every field whose type an editor types or picks a value for: `text`, `string`, `richtext`, `integer`, `biginteger`, `decimal`, `float`, `double`, `boolean`, `date`, `datetime`, `time`, `enumeration`, `json`. On `media` and `component` it is `schema.invalid`; so is `null`. The value must be one the API accepts on a write of that field: the field type's own value check, with the field's `unsigned` and `options` (an `enumeration` default is one of its `options`), else `schema.invalid` with path `fields[i].default`. A `richtext` default is checked with no media origin and is refused when sanitizing changes it (so it holds no image). It is metadata only (comment-only migration, no column `DEFAULT`); stored documents keep their values when it is added, changed or removed. `GET /content-types` field views carry it, in the API's value form (a `time` as `HH:MM:SS`, a `biginteger` as a digit string), only when the schema sets it. The API never applies it: only cms-admin does (CE-5 in [content-editing](../content-editing/SPEC.md); Q-TID4). It is allowed on a `sensitive` field and, being schema metadata, holds no secret (Q-TID5). Defaults are fixed values only (Q-TID3). A new type that takes a value is one field type entry that says it accepts a default.

### Data steps (feature `header-restructure`, ADR 0026, user 2026-11-19)

- **CM-12 Data steps keep data through a restructure.** `content:generate --data-step <file>` places a reviewed SQL file (DML and `DO` blocks only) inside the generated migration, after the renames, creates and added columns and before the destructive statements (type changes, dropped columns, dropped tables), all in the migration's one transaction. The file declares each destructive change it covers as `-- carries <target>` or `-- discards <target>: <who decided, date>` (`<table>.<column>` or `<table>`). Without `--allow-destructive` the migration is written only when every destructive change is declared; a declaration that names none of them is refused. A field that becomes an `enumeration`, or whose `options` shrink, is checked in the data step: a stored value outside `options` stops the migration.

### Link-only types (feature `cv-private-link`, public-site PS-5, user 2026-11-19)

- **CM-13 `linkOnly` type option.** A collection type's schema may set `"linkOnly": true` (top level, next to `draftAndPublish`; optional, default `false`): its documents are reached only by their `documentId`, never by a list. On a single type it is `schema.invalid`. It lives in the definition, the registry and `snapshot.json`; turning it on or off makes no SQL statement. For a link-only type, a list read (the REST collection list of content-editing CE-11 with any filter, sort, search or page, and the GraphQL `<type>List` root field) is served only to an actor that holds a write action (`create`, `update`, `delete`, `publish` or `unpublish`) on that type, as the owner and any role with a write action on the type do in cms-admin. An actor that may read the type but holds no write action on it (a read-only role, an API token whose scope reads only) gets REST `403 DOCUMENT_LIST_NOT_ALLOWED`, and GraphQL leaves the `<type>List` field out of that actor's schema, so asking for it fails validation like an unknown field (D18 "hidden = unknown"). An actor with no read on the type is refused as for any type it cannot read (REST `403 FORBIDDEN`, a reviewer the unknown-slug `404` of reviewer RV-15; GraphQL refuses the type's root fields like unknown fields), before this rule, so the answer never tells that the type is link-only; for an owner-only type (public-site PS-10, Q-CVS5) that is every actor without a row naming the slug, anonymous with the `public` role, `guest`, `reviewer` and the default `editor` and `admin` included. Reading one document by `documentId` (the REST collection item read of CE-12, GraphQL `<type>(documentId:)`) is unchanged for an actor that may read the type: published only for a read-only actor, with its field masks (D3), and the same not-found answer for an unknown and an unpublished id. cms-admin shows a refused list with its existing forbidden state. The schema builder (D24) keeps the option when it saves a type; a control for it in the builder is not in this feature. `page-cv-b` is a link-only type (public-site PS-5, PS-9); `page-cv-a`, the first one (Q-CL6), is removed (public-site PS-19).

### Item title fields (feature `component-item-collapse`, user 2026-11-26)

- **CM-14 `titleField` and `subtitleField`.** Optional on a `component` field with `repeatable: true`; on a non-repeatable component or any other field they are `schema.invalid`. Each value is the `name` of one direct child field of that component (not a field of a nested component) whose type has a one-line text form: `text`, `string`, `enumeration`, `integer`, `biginteger`, `decimal`, `float`, `double`, `date`, `datetime`, `time`. A name that is no child, or a child of another type (`boolean`, `richtext`, `json`, `media`, `component`), is `schema.invalid` with path `fields[i].titleField` / `fields[i].subtitleField`. `subtitleField` needs a `titleField` and names a different child (else `schema.invalid`, path `fields[i].subtitleField`). Both are metadata only, like `width` (comment-only migration, no DDL; stored documents unchanged; no REST or GraphQL value changes). `GET /content-types` component views carry each one only when the schema sets it. cms-admin uses them for the collapsed item header (CE-6 in [content-editing](../content-editing/SPEC.md)); the schema builder sets them (SB-8, SB-12 in [schema-builder](../schema-builder/SPEC.md)). A new type that may serve as an item title is one field type entry that says so.

### Schema folder layout (feature schema-save, schema-builder Q-SBS1, user 2026-11-29)

- **CM-15 One folder per content type.** Each content type's definition lives in `apps/cms-api/content/schemas/<slug>/schema.json`, the folder named by the type's `slug`. `content:generate`, `graphql:print-schema` and every other reader of the schema folder load only `schema.json` of each type folder; a folder whose `schema.json` is missing or whose `slug` differs from the folder name, and any `.json` file directly in `content/schemas/`, fail the load with a message naming the path, so a half-moved tree never generates. The 9 existing flat files `<slug>.json` move to `<slug>/schema.json` unchanged (one commit, `git mv`); the move changes no definition, so it makes no migration and `snapshot.json` stays as it is (`content:generate --check` and `graphql:print-schema --check` pass on it). Every doc, test and script that names a schema file follows the new path. The schema builder saves into this layout (SB-18).

### Kept tables and columns (schema builder destructive save, schema-builder Q-SBD5, user 2026-12-01)

- **CM-16 Kept tables and columns.** A destructive change that drops a column or a table may instead be kept: the planned migration leaves out its `DROP` statement, the column or table stays in the database with its data, and `snapshot.json` lists it under `kept` (`[{ "target": "<table>.<column>" | "<table>", "parent"?: "<table>" }]`, optional, sorted; `parent`, on a kept table only, names the table its `parent_id` points to, so case 2 below can drop it first; a table's own columns are not listed). Only the schema builder's "Delete from schema only" keeps a change (SB-22); a type change cannot be kept. A kept target is in no definition, so the registry, REST, GraphQL and cms-admin never read or write it; content columns take `NULL`, so writes go on. In these two cases the planner drops a kept target, as a destructive change of kind `drop-kept` that needs confirming like any other (`--allow-destructive`, a `discards` declaration of CM-12, or SB-22 "Delete now"), and leaves `kept` when dropped:
  1. a column or table the plan would create, or a table it would rename to (CM-5), under a kept name drops the kept one first; its `DROP` is the one destructive statement placed before the additive statements;
  2. a dropped table takes its kept columns with it, and a dropped table with kept tables below it drops them first (children first), as the parent foreign key needs.
  A renamed table (CM-5) renames its kept entries. A snapshot without `kept` reads as none (as CM-6 reads old snapshots), and `content:generate --check` compares definitions only, so a save that keeps data passes it.

### Migration files only for database changes (user 2026-12-27)

- **CM-17 No SQL, no migration file.** `content:generate` and the schema builder write a `content/migrations/<NNNN>_<label>.sql` file only when the plan has at least one SQL statement or a data step (CM-12). A change of definition metadata only (labels, widths, `options`, `default`, `text` to `string`, a kept drop of CM-16) updates `snapshot.json` alone, and `content:migrate`, which runs on every deploy, copies it into `content._content_types`. Where CM-1, CM-8 and other places say "comment-only migration", this holds instead. Migration files already written stay as they are.

### Page metadata field type (user 2026-12-30, feature `about-me`)

Source request (user 2026-12-30): "metadata nên có một field json cấu hình trên schema để dễ chỉnh sửa, page sẽ fetch phần đó về kết hợp mới metadata mặt định để làm metadata của page"; in English: metadata should have a JSON field configured on the schema so it is easy to edit; the page fetches it and combines it with the default metadata to make the page's metadata. Which types carry it and how the web uses it: public-site PS-20, about-me AM-21, web WEB-16.

- **CM-18 `metadata` field type.** A new field type that holds the search and sharing values of one public page as one typed JSON object, stored in a `jsonb` column, checked by cms-api on every write (user 2026-12-30: typed and validated, not free JSON).
  - **Shape.** Every key is optional: `title` (text), `description` (text), `image` (`{ url, alt }`, both text), `openGraph` (`{ title, description }`, both text, the values for sharing when they differ from the search ones, Q-PM5), `canonical` (text), `noindex` (boolean). Any other key, at any level, is refused. `null`, or an object with no key, means "no value".
  - **Text values.** Plain text, trimmed before the check; a value that is empty after trimming is stored as absent, so "a key that has text" (WEB-16) is decided once, here. No control character (U+0000 to U+001F, U+007F) is allowed, the line break included. Caps: canonical-values "Page metadata".
  - **Addresses.** `image.url` is an absolute `https:` URL with a host and no user name or password, or a path on the site. `canonical` is a path on the site only (Q-PM1). A path on the site starts with exactly one `/`, holds no `\`, no whitespace and no `#`, and is not `//...`. Every other form (`http:`, `javascript:`, `data:`, a relative path) is refused.
  - **Refusal.** A value of the wrong shape answers HTTP 400 in the shared validation error shape (the field path, never the stored or sent value), as any other field value of the wrong form (D28); never 500.
  - **Where it may stand.** Only at the top level of a content type, at most one per type (one page, one set of values; a collection gives one per document). In a component, a second one in a type, or with `required`, `sensitive` or `default` it is `schema.invalid` with the field's path. It takes no list filter or sort and cannot title a component item (CM-14).
  - **Reads.** REST returns the stored object (keys left out when absent); GraphQL types it as the object `PageMetadata` with the nested `PageMetadataImage` and `PageMetadataOpenGraph`, every field nullable, readable by whoever reads the type (the web's `APP_API_TOKEN` included). The masked value is `null`.
  - **Next field type of this kind.** One spec in the field-type registry and one GraphQL object type; the definition checks of "Where it may stand" are a property of the spec, not a rule for one name.

## Acceptance

Global success criteria of this flow ([ACCEPTANCE.md](../../global/ACCEPTANCE.md)): 16, 31.

## Decisions

**D10 Content engine.** One engine for all content types: JSON schema → validated definition → generated SQL migration in PG schema `content`, applied by a migration command/Job, never at request time. Prisma owns only `public`, so Prisma migrate never sees content tables or proposes a drift reset. Adding a schema = generate → review the migration → deploy; nothing happens "automatically on file drop". Destructive changes (drop or rename a field) need an explicit `--allow-destructive` flag and a written data-migration note. Amended 2026-12-01: a schema builder save may stand for both, through the owner's confirmation and its migration lines (D24, SB-22).

Q1 (Kysely for content queries) is global: [DECISIONS.md](../../global/DECISIONS.md).

**Field metadata and component names.** CM-1..CM-10: `docs/adr/0019-content-field-metadata-and-component-names.md` (accepted 2026-11-05, user). The cms-admin side (labels, inputs, widths) is CE-1..CE-3 in [content-editing](../content-editing/SPEC.md).

**Data steps.** CM-12: `docs/adr/0026-content-migration-data-steps.md` (accepted 2026-11-19, user).

## Out of scope

Group 2 owner-private runtime DDL ([out of scope](../../../SPEC.md)).

## Open questions

The field default answers Q-TID3..Q-TID5 (CM-11) are in [schema-builder](../schema-builder/SPEC.md) "Answered questions".

For the user (page metadata, CM-18; the requirements follow the recommended answer until the user answers):

| ID | Question | Recommended answer and trade-off |
| --- | --- | --- |
| Q-PM1 | May `canonical` name another site? | No: a path on the site only, made absolute on `WEB_ORIGIN` by the web. A canonical on another host tells search engines to index that host instead, so a typo or a changed value takes the page out of search. Trade-off: content syndicated from another site cannot point its canonical there |
| Q-PM5 | What the "open-graph" key holds | `openGraph.title` and `openGraph.description`: the share preview texts when they should differ from the search title and description; the share image is the `image` key and `og:type` stays `website`. Trade-off: no per-page `og:type` (`profile`, `article`); one more enumeration key would allow it when a page needs it |

For the user (ADR 0019 "Open"; the generated migration, task CPS-3, waits for them):

- **Q-CPS1** `cv-page.json` uses `"type": "number"` for `teamSize`, a type the engine does not have. Recommended: `integer` (the type `teamSize` had, as in `resume.json`; no new type). Trade-off: a new `number` type (alias of `integer` or `decimal`) adds a registry entry, a cms-admin input and a second word for one thing.
- **Q-CPS3** The new `cv-page.json` drops `cv_page.company`, `cv_page__experience__role.projects` (text) and the table `cv_page__project` (projects move under roles). Recommended: accept the drop with `--allow-destructive` and a note "cv-page data in these columns is not carried over" (apps/web reads `resume`, not `cv-page`; cv-page holds test data). Trade-off: any cv-page rows there are lost; keeping them needs a hand-written copy step outside the generator (ADR 0019 option B, rejected).
- **Q-CPS4** `component` values for `resume` and `header`. Recommended: the singular of each name: `resume` `skill`, `experience`, `role`, `project`, `education`, `language`, `referee`; `header` `nav`, `sub_navigation` (`subNavigation`), `author`. Tables become `resume__experience__role__project`, `header__nav__sub_navigation`, ... (renamed with their data, CM-5). Trade-off: keeping `component = name` keeps today's table names and needs no rename, but mixes plural and singular names across types.
