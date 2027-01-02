# input-hardening
Done: 2027-01-02 · Type: BugFixed · Branch: fixed/input-hardening (local, not pushed) · Commits: c012015b..bd0cd54e · Apps / packages: apps/cms-api, apps/cms-admin, packages/form-commons, apps/web (tests), apps/e2e

## Overview
Closes defect S2 of the doc review (D28, criterion 32). cms-api refuses a request that is too large, that holds characters the database cannot store, or that holds a value over its documented cap, and never repeats the sent value. The document form shows the caps before it sends. A probe set sends hostile values to every write route, and a new route without a probe fails the test.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Request boundary | 16 KiB cap on routes without a session, 100 KB on the others; U+0000 and lone surrogates answer 400 | IH-1, IH-2 |
| Content value caps | caps for text, string, richtext and json in cms-api, shown in the document form | IH-3, IH-4 |
| Probe set and inventory | hostile values against every cms-api write route and web BFF route; `input-inventory.md` filled in | IH-5, IH-6 |

## Structure
- apps/cms-api/src: `common` (middleware, validation, filters), `modules/content-engine/domain/field-types/ValueCaps.rules.ts`, `modules/graphql/http`, messages in `modules/access/domain`, `modules/media`, `modules/reviewer`, `modules/identity`
- apps/cms-api/test: `fixtures/{HostileValues,WriteRouteProbes,WriteRouteWorld}.fixture.ts`, `integration/{BodyLimits,UnstorableText,WriteRouteProbes}.integration.spec.ts`, `architecture/PublicBodyLimit.architecture.spec.ts`
- apps/cms-admin/src: `features/content/fields` (ValueCaps rules), `features/content/Content.errors.ts`, `views/document-edit`
- packages/form-commons: `RichtextInput.tsx` · apps/web/test: `BffHostileValues.test.ts` · apps/e2e: `ContentValueCaps.e2e.spec.ts`, coverage map
- docs: `input-inventory.md`, `canonical-values.md`, `patch-cms-api-unreleased.md`, module docs

## Major issues
| Issue | Problem | Impact | Root cause | Fix |
|---|---|---|---|---|
| CIHA-SEC-2 | An upload with a second file, or a file in a wrong field, left a stream error nobody handled | The API process stopped (older defect) | The `file` handler returned before it added an error listener | The listener is added first |
