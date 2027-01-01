---
flow: content-editing
modules: apps/cms-api/src/modules/documents, apps/cms-api/src/modules/access, apps/cms-api/src/modules/content-engine, apps/cms-api/src/modules/media, apps/cms-admin/src/features/content, apps/cms-admin/src/features/content-types, apps/cms-admin/src/views/collection-list, apps/cms-admin/src/views/document-edit, apps/cms-admin/src/views/status, packages/form-commons/src/components/forms
---

# Content editing: flow

Part of the [project spec](../../../SPEC.md). Flow `content-editing`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Actors

- **Editor / Admin / Owner**: with permissions on the content type.
- **cms-api documents**: commands and queries over the content tables, through the access rules.

## Steps

1. Read by kind (D36): a single type reads its one document with `GET /documents/single/:slug` (CE-10); a collection lists with `GET /documents/collection/:slug` with status, filter, sort, page (CE-11) and reads one document with `GET /documents/collection/:slug/:documentId` (CE-12); unreadable fields come back masked, filter or sort on them is `400 FIELD_NOT_READABLE`. The collection list page shows the ID column, the sortable Status, the filter rows and the row actions menu (CE-19..CE-22) over the shared pagination (cms-admin ADM-16).
2. Edit: the form sends `PUT /documents/collection/:slug/:documentId` (a single type: `PUT /documents/single/:slug`, CE-15) with `version`; a create on a single type that already has a document answers `409 DOCUMENT_SINGLE_EXISTS`; a stale version answers `409 DOCUMENT_VERSION_CONFLICT` with masked `server`, `submitted` and `diff`, and the merge dialog resubmits.
3. Presence: the editor sends a heartbeat at the presence period (canonical-values "Presence"); the banner lists other active editors.
4. Publish: `POST /documents/collection/:slug/:documentId/publish` or `POST /documents/single/:slug/publish` with `expectedVersion`; one CONTENT transaction replaces the published rows with a deep clone of the draft.
5. Bulk (collections only, `POST /documents/collection/:slug/bulk/*`): create, publish, unpublish, delete, each `{ atomic, items }`, at most 50 records.

```mermaid
sequenceDiagram
  actor E as Editor
  participant UI as cms-admin editor
  participant G as Auth and permission guards
  participant DC as DocumentsCommandService
  participant P as PublishService
  participant AP as AccessPolicyService
  participant R as KyselyDocumentRepository
  E->>UI: edit the draft
  UI->>G: PUT /documents/collection/:slug/:documentId (version)
  G->>DC: update allowed on this type
  DC->>AP: row filter + writable fields
  DC->>R: UPDATE version + 1 WHERE version matches (locks the row)
  alt version differs
    DC-->>UI: 409 DOCUMENT_VERSION_CONFLICT (masked server, submitted, diff)
    UI->>UI: ConflictMergeModal: merge and resubmit
  else same version
    DC->>R: replace tree
    DC-->>UI: 200 new version
  end
  E->>UI: Publish
  UI->>G: POST .../:documentId/publish (expectedVersion)
  G->>P: publish(actor, slug, documentId, expectedVersion)
  P->>AP: rowFilter(actor, publish, slug)
  P->>R: CONTENT transaction: lock draft and published rows
  P->>R: load draft tree, delete old published rows
  P->>R: insert deep clone with published_at, copy version
  P-->>UI: 200 documentId + version
  Note over P: activity recorder is told after commit, its failure never fails the request
```

### Document states

```mermaid
stateDiagram-v2
  [*] --> Draft: create
  Draft --> Published: publish (expectedVersion)
  Published --> Modified: save the draft
  Modified --> Published: publish
  Modified --> Published: discard (draft restored from the published rows)
  Published --> Draft: unpublish
  Modified --> Draft: unpublish
  Draft --> [*]: delete
  Published --> [*]: delete
  Modified --> [*]: delete
```

Types without draft and publish have only the saved document: save and delete.

### Discard the draft changes

```mermaid
sequenceDiagram
  actor E as Editor
  participant API as cms-api documents
  E->>API: POST .../discard (expectedVersion)
  alt may not write every field
    API-->>E: 403
  else draft version differs
    API-->>E: 409 version conflict
  else nothing published, or not modified
    API-->>E: 409 DOCUMENT_NOT_MODIFIED
  else accepted
    API->>API: replace the draft tree with the published tree, both rows get version + 1
    API-->>E: 200 documentId + version
  end
```

### Bulk actions

```mermaid
flowchart TD
  req["POST .../bulk/{create|publish|unpublish|delete} { atomic, items }"] --> limit{at most 50 items and no repeated id?}
  limit -- no --> bad([400])
  limit -- yes --> item[apply the next item]
  item --> ok{item ok?}
  ok -- yes --> more{more items?}
  ok -- no --> atomic{atomic?}
  atomic -- yes --> back([nothing is written, the failing index is reported])
  atomic -- no --> record[record the item error, keep the rest] --> more
  more -- yes --> item
  more -- no --> done([200: succeeded, failed, per-item results])
```

A non-atomic `create` checks every item first and inserts the valid ones in one batch, so a database error in that batch fails the whole request.

### Presence

```mermaid
sequenceDiagram
  actor E1 as Editor 1
  actor E2 as Editor 2
  participant API as cms-api documents (memory)
  E1->>API: POST .../presence (state)
  API-->>E1: active editors
  E2->>API: POST .../presence
  API-->>E2: Editor 1 and Editor 2
  Note over API: an entry expires 150 s after its last heartbeat
```

## Authorization decision

Every content request is authorized as in [apps/cms-api/FLOW.md](../../apps/cms-api/FLOW.md) "Authorization decision".

## Modules in this flow

<!-- flow-modules:start (generated by .claude/bin/module-index from `modules:`; edit only the Role column) -->
<!-- prettier-ignore-start -->

| Module | Role in this flow | Doc |
|---|---|---|
| `apps/cms-api/src/modules/documents` | Document list, read, create, draft save with version check, publish, bulk, presence | [documents.md](../../modules/cms-api/documents.md) |
| `apps/cms-api/src/modules/access` | Row filter, field projection, write allowlist, document auth guard | [access-control.md](../../modules/access-control.md) |
| `apps/cms-api/src/modules/content-engine` | Content storage and definitions | [content-engine.md](../../modules/cms-api/content-engine.md) |
| `apps/cms-api/src/modules/media` | Media references inside documents | [media.md](../../modules/cms-api/media.md) |
| `apps/cms-admin/src/features/content` | Content API client, dynamic document form, field registry, richtext | [content.md](../../modules/cms-admin/content.md) |
| `apps/cms-admin/src/features/content-types` | Content type catalog for the menu and forms | [content-types.md](../../modules/cms-admin/content-types.md) |
| `apps/cms-admin/src/views/collection-list` | Collection list page with bulk actions | [collection-list.md](../../modules/cms-admin/collection-list.md) |
| `apps/cms-admin/src/views/document-edit` | Create and edit page, presence banner, version-conflict merge | [document-edit.md](../../modules/cms-admin/document-edit.md) |
| `apps/cms-admin/src/views/status` | Shows the share of published, modified and draft documents on the home page (CE-25) | [views-status.md](../../modules/cms-admin/views-status.md) |
| `packages/form-commons/src/components/forms` | Form inputs (text, number, select, switch, json, date, media, richtext), bulk action bar | [forms.md](../../modules/form-commons/forms.md) |

<!-- prettier-ignore-end -->
<!-- flow-modules:end -->
