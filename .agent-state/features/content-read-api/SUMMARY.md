# content-read-api
Done: 2026-12-21 · Commits: fb19ff7c..6d1a8845 · Apps / packages: apps/cms-api, apps/cms-admin, apps/e2e, scripts, docs

## Overview
Every document read and write moves to kind routes: `/documents/single/:slug` for single types and `/documents/collection/:slug` for collection types. The old document routes without a kind segment are removed (Break). cms-admin reads its own rights from the session and caches the content type schema for five minutes.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Document routes by kind (cms-api) | Reserved `single`/`collection` slugs; kind-guarded reads and writes; single-create `409 DOCUMENT_SINGLE_EXISTS`; seeds and integration specs on the kind routes | CR-1 to CR-7 |
| cms-admin and e2e on kind routes | Content API client by kind; one page per single type at `/content/:slug`; e2e on kind routes; old routes removed (`404`) | CR-8 to CR-12 |
| Own rights and schema cache | `GET /auth/me` carries own role rows; session keeps them; `GET /roles` only on role and account pages; `GET /content-types/:slug` kept five minutes; admin read e2e spec | CR-13 to CR-17 |

## Structure
- apps/cms-api
  - modules/documents: `http/SingleDocuments.controller.ts`, `http/CollectionDocuments.controller.ts`, `http/TypeKind.guard.ts` (new); `application/SingleDocument.service.ts` (new); `Bulk.controller.ts`, `Documents.requests.ts`, `DocumentsQuery`/`DocumentsCommand` services, `Publish`/`Discard`/`Presence` services, repository and module changed; `Documents.controller.ts` removed.
  - modules/identity, modules/access, modules/content-engine: auth controller and service, access policy, reserved slugs and their rule specs changed.
  - test: `fixtures/DocumentRoutes.fixture.ts` (new); integration specs `DocumentsByKindRead`, `DocumentsByKindWrite`, `DocumentsSingle`, `AuthMePermissions` (new); existing document, reviewer, media and graphql specs changed.
- apps/cms-admin
  - features/content: `api/Content.api.ts`, `api/Content.queries.ts`, constants and errors changed; `useContentTypeQuery` (five-minute cache).
  - features/auth and features/access: session slice keeps own rows and re-reads after renewal; `useCallerAccess.ts` reads own rights from the session.
  - views: `document-edit/` (single and access tests, `DocumentEditPage.tsx`, `DocumentActions.tsx`, `PresenceBanner.tsx`), `collection-list/` (`SingleTypeRedirect.tsx` (new), `CollectionListPage.tsx`, `useCollectionList.ts`), `role-permissions/`, `schema-builder/`, `ContentRoutes.tsx`, `Views.registry.ts`.
  - config: `Api.endpoints.ts`, `Http.constants.ts`, locale `Content.ts`, `copy.snapshot.json`.
- apps/e2e
  - tests: `DocumentRoutesByKind.e2e.spec.ts` (new), `AdminReadRequests.e2e.spec.ts` (new), `ContentSingleType.e2e.spec.ts` (new); endpoint map and fixtures (`Api.endpoints.ts`, `Session.fixture.ts`, `PublishedDocument.fixture.ts`, `RichtextDocument.fixture.ts`) changed; existing content specs changed.
- scripts
  - `smoke/SeedContent.mjs`, `smoke/content.sh`, `lib/demo-seed.sh`, `dev-stack.sh`: seeds on kind routes.
- docs
  - `modules/cms-api/documents.md`, `identity.md`, `content-engine.md`; `modules/cms-admin/` (content, document-edit, collection-list, access, auth, role-permissions, schema-builder); `modules/e2e/src.md`; `modules/access-control.md`, `modules/graphql.md`, `MODULES.md`.
- root
  - `CHANGELOG.md`, `apps/cms-admin/README.md`, `apps/cms-api/README.md`.

## Major issues
| Issue | Problem | Impact | Root cause | Fix |
|---|---|---|---|---|
| CCRA-qc#1 | `demo_document_path` read an unbound `$3` on collection create; `seed_cv_b` used the old file and route paths | `pnpm demo` failed with 404 and stopped the dev stack; `dev:stack` seeded an empty unpublished `page-cv-b` | CR-7 moved the seeds to kind routes but missed the create form and `seed_cv_b` | Optional id in `demo_document_path`; `seed_cv_b` uses the kind folder and path |
