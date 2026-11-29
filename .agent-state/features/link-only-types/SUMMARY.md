# Feature 52: link-only-types

## Overview
`page-cv-a` is a link-only content type. Over REST and GraphQL only an actor with a write action on it can list it; every actor can still read one published CV by id. The stack start check now proves that the content token cannot list CVs.

## Structure
- apps/cms-api
  - content-engine: `linkOnly` collection option; comment-only migration 0021; `page-cv-a` sets it.
  - access: `canWriteAny` on the policy evaluator; write actions named once.
  - documents: list refused with `403 DOCUMENT_LIST_NOT_ALLOWED` before any query.
  - graphql: list field left out of a read-only actor's schema; schema cache key includes the listable set.
- apps/cms-admin: schema builder keeps `linkOnly` on import and export.
- scripts/lib/stack-seed.sh: start check proves the list is refused and the profile email is masked.
- apps/e2e/tests/LinkOnlyList.e2e.spec.ts: e2e for link-only lists.
- docs: content-schema, content-engine, access-control, documents, graphql, schema-builder module docs.

## Commits
Base 0780e71d, head b52d9344:
- 4e6a98cb accept linkOnly content type option and set it on page-cv-a
- 80ca41cc refuse the list of a link-only type to actors without a write action
- 73c861ca leave a link-only list out of a read-only actor's GraphQL schema
- d6ab2e1b keep linkOnly on schema builder import and export
- f950cd69 check at stack start that the content token cannot list a CV
- b52d9344 e2e spec for the list of a link-only type

## Resolved issues
None (major issues).
