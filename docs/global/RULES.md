---
summary: Rules every change must keep in every app; rules shared by several flows name those flows
replaces: §5 Naming rules, §5 Constants placement, §10 no literals and shared tooling, §13 Always / Ask first / Never
---

# Global rules

Part of the [project spec](../../SPEC.md). Rules for one app: `docs/apps/<app>/RULES.md`; rules for one flow: `docs/flows/<flow>/RULES.md`. A section that covers only some flows names them in an `Applies to:` line; no line means all flows. A decision id (`D..`) is listed in [DECISIONS.md](DECISIONS.md) with the file that holds it.

## Boundaries

- **Always:** write tests with each task · run Prettier, lint and typecheck before committing · use constants/config, not literals · route every record payload through the serializer · use parameterized SQL · keep `.env.example` in step with config.
- **Ask first:** adding any dependency not listed in [stack-and-commands.md](reference/stack-and-commands.md) · DB schema changes outside the current task · changing a value in [canonical-values.md](reference/canonical-values.md) · changing a decision ([DECISIONS.md](DECISIONS.md)) · CI/deploy changes · deleting files.
- **Never:** make the site public (public DNS record, public ingress or announced URL) before the launch gate ([FLOW.md](FLOW.md) "Launch gate", phase LG) has passed and the user has approved the launch in writing · read or edit `.env*` (except `.env.example`) · commit secrets · interpolate identifiers or slugs into SQL · build v2 backlog items · trust client-supplied permissions/`_maskedFields` · log OTPs, tokens or passwords in production · add AI attribution to commits.

## Naming

Naming rules (ADR 0008, user decisions 2026-10-25/26, revision 3 accepted 2026-10-26 with Q-FN12..Q-FN16): one format in every TypeScript package (cms-api, cms-admin, web, form-commons, ab-slider, e2e, base-config), for `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs` only; other file types (CSS, JSON, Markdown, shell scripts, images) keep their conventions (Q-FN13). The general rule is `code-standards` §4.5 "File and folder names" (agent layer, project-agnostic; each project has its own copy, naming nothing from this repo, Q-FN15): folders `kebab-case`; files `<use><PascalCase>.<feature>.<ext>`, `<use>` only when the main export is one React hook, `<feature>` one optional word only when needed, never by habit. Repo specifics:

- Framework folder syntax kept (Next.js `[param]`, `(group)`, `_private`); e.g. `content-engine/`, `bulk-action-bar/`.
- Files `<PascalName>.<feature>.<ext>` when a word is needed (`Health.controller.ts`, `TransactionRunner.port.ts`, `TokenExpiry.rules.ts`), else `<PascalName>.<ext>`. `<PascalName>` never repeats its word (`Security.errors.ts`, not `SecurityError.errors.ts`); error files `<Feature>.errors.ts`, or `<Flow>.errors.ts` when a feature has several (`Login.errors.ts`). Hooks: `use<PascalName>.<ext>`, no hook word (`useSetupStatus.ts`, `useCurrentUser.ts`; Q-FN12); a word only if the general rule needs one (tool/config selects by it, or it separates same-named files in a folder), none today. Hook words `query`, `mutation`, `state` are retired.
- Word test (first match decides): one hook → `use<PascalName>.<ext>`; several TanStack hooks of one feature → `<Feature>.queries.ts`, no `use`; one React component (pages included) → no word, file = component name (`LoginPage.tsx`, `Button.tsx`); cms-api and apps/e2e files always carry a word (Nest roles, layer rules, Playwright / Jest globs select by it); otherwise only when a tool/config selects by it or it separates same-named files in a folder.
- Open word set (revision 3): the table below is the vocabulary in use, not an allow-list; one meaning, one word. If no row fits, the builder picks one plain lower-case word, never vague (`helper`, `util`, `utils`, `misc`, `common`, `types`, `component`), lists it in the unit record, and the planner adds the row. No guard or constants file lists the words.
- Tests: package suffix on the full name, `.spec.ts` in cms-api and e2e (e2e `tests/`), `.test.ts(x)` elsewhere and for the e2e `node:test` checks in `apps/e2e/src/` (`AnonymousActor.service.spec.ts`, `useContentNavItems.test.ts`, `LoginPage.test.tsx`); scenario splits add one lower-case variant before the suffix (`AccountMenu.login.test.tsx`).
- Kept as is: framework-fixed names (`index.ts`, `main.ts(x)`, `.d.ts`, Next.js `page.tsx` / `layout.tsx` / `not-found.tsx`, `proxy.ts`, `instrumentation.ts`), package-root tool configs (`vite.config.ts`, `eslint.config.mjs`, ...), generated code. Types-only and re-export-only files merge into their nearest neighbour (`code-standards` §4.4).
- Check: ESLint rule `abyss/file-names` (owner `@abyss/base-config/eslint`), on via `baseEslint({ fileNames })` for `src/`, `test/`, `tests/` of each package, every one of which passes `fileNames` (ADR 0008 revision 3). It checks `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs` (Q-FN13): shape (no word list), kebab-case folders, `use` prefix <-> one exported React hook, a word repeating its name, the required word (cms-api, e2e), test suffix per folder. Each package passes only its options (framework file names, route-segment folders, test suffixes, word required). Whether a word was needed is a review check, not lint.
- A `.port.ts` sits in a cms-api module's `application/`, in `src/infrastructure/` (role `port`: `application/` may import it), or in a `src/common/` pipeline folder as a seam the app binds (its folder's role, e.g. `pipeline`: only `http/` may import it; `ThrottleSubject.port.ts`). One endpoint map per frontend in `src/config/` (`Api.endpoints.ts`), one for e2e in `apps/e2e/src/Api.endpoints.ts` (FN-e2e-2).

The word vocabulary and the project tree: [reference/project-structure.md](reference/project-structure.md).

## Constants and literals

Constants placement (Q-A1): a constant lives next to its one owning module or feature, in `<Module>.constants.ts` (cms-api) or `features/<feature>/<Feature>.constants.ts` (frontends); others read it through the owner's `index.ts`. cms-api `common/constants/` and frontend `config/` hold only values shared by several modules or the app shell (env, endpoints, routes, HTTP, auth, copy).

- No literals for routes, limits, headers, cookie names or URLs: they live in the owning module's `*.constants.ts`, in `common/constants/*.constants.ts` when shared, or in config (project `code-standards` skill).

## Shared tooling

- Prettier, ESLint and Oxlint from `@abyss/base-config` (`/prettier`, `/eslint`, `/oxlint`): the base holds the shared rules; each project extends it locally with its own plugins and rules (React, Next, Nest, Playwright). Built with `tsc` to `dist/` (ESM + `.d.ts`), exports point at `dist/`; turbo builds it before any consumer task (D3).

## Structure checks

The structure check keeps the file and folder limits of `code-standards` §4.4 in every TypeScript package, so new overlap, oversized or tiny files and crowded folders fail lint instead of waiting for a reviewer (user 2026-12-23, feature structure-cleanup).

1. **Owner and run.** `@abyss/base-config` owns the check (one command, `StructureCheck.command.ts`). Root `pnpm structure:check` runs it over every workspace package that has a `src/` folder and is not git-ignored; root `pnpm lint` runs it after the linters, never through turbo's cache. Every package under `apps/` and `packages/` with TypeScript source has a `structure-check.json` (the git-ignored `packages/referrence` excepted); a TypeScript package without one makes the check fail, so no package passes by being skipped.
2. **Rules** (the id is what the check prints):
   - `import-cycle`: a file-level import cycle inside one package, through relative imports and the package's `tsconfig.json` `paths` aliases (other workspace packages are not followed). Type-only lines (`import type`, `export type`) do not count; a value import on a line that also names a type does.
   - `duplicate-export`: one exported value name (function, const, class, enum) defined in two non-test files of one package. Framework export names the package lists (Next.js `GET`, `POST`, `metadata`, `dynamic`, ...) do not count.
   - `oversized-file`: a non-test source file over **300** lines.
   - `tiny-file`: a non-test source file under **30** lines, except `index.ts(x)`, wiring files (`*.module.ts`, `*.setup.ts(x)`), React component files (`<PascalName>.tsx` with no word, Naming), `.d.ts`, generated code and the framework file names the package lists.
   - `crowded-folder`: a folder holding more than **12** non-test source files directly (sub-folders not counted).
3. **What is counted.** Tests (`*.test.*`, `*.spec.*`), fixtures (`*.fixture.*`), mocks (`*.mock.*`) and the generated folders the package lists are never counted, except that `crowded-folder` and `tiny-file` count the fixture files under a folder the package lists in `countedFixtureFolders` (default `["test"]`; `apps/e2e` lists `src`, where its fixtures live). A fixture beside the source it tests (outside those folders) belongs to its tests and is not counted.
4. **Not checked here.** Layers, module edges, feature order, facades and file names keep their own guards (the cms-api architecture specs, the frontend `*.architecture.test.*` guards, form-commons `KitBoundaries`, Naming "Check"); the structure check never repeats them.
5. **Baseline that only shrinks.** Each package's `structure-check.json` holds `sourceRoots`, `frameworkNames`, `ignore` (generated folders), `countedFixtureFolders` (point 3), `debt` (one entry `{ rule, path, symbol? }` per known violation, to be paid down) and `accepted` (same shape plus `why`, for a violation that is the right design, such as the two CV page designs of ADR 0028). The check fails on a violation in neither list and on a `debt` entry that no longer occurs (stale): a change that pays off a violation deletes its `debt` entry in the same commit, so the list never grows or lingers silently.
6. **Ask first.** A new `debt` or `accepted` entry, or a raised limit, needs the user's yes; a builder that needs one reports `blocked` with the violation and its options. A builder never edits the baseline to make the check pass, other than deleting the entries its change paid off.
7. **Output.** Each finding is one line, `<rule> <path>[ <symbol>]: <measure> - <what to do>`, where the fix is the one from `code-standards` §4.4: merge into the nearest neighbour, split by use case, group into use-case sub-folders, or keep one owner and import it through its `index.ts`.
8. **Adding to it.** A new rule is one rule id and one function in the command, added to this list first; a new package opts in with one `structure-check.json`; a new framework export or file name is one `frameworkNames` entry in that package; a package whose shared fixtures live outside `test/` lists that folder in `countedFixtureFolders`.

## Tests and the content types of the repository

Applies to: content-modeling, schema-builder, content-editing, access-admin.

1. The owner adds, edits and deletes content types freely (schema-builder SB-18, SB-24), so no unit, integration or e2e test asserts how many types exist or lists them all. A test that walks them reads `apps/cms-api/content/schemas/`.
2. A cms-api integration test that needs a certain type takes it from the frozen fixture folder of the tests, never from the repository's schemas. The migration history specs are the exception.
3. An e2e spec that uses a type only as a sample skips with a reason when the type is gone. A spec of a page apps/web builds from a type fails when that type is gone, because the page is broken too.

## Production config and security headers (D17)

1. With `NODE_ENV=production`, config fails fast on `MAIL_PROVIDER=console`, a missing secret, or a secret under 32 bytes; the boot config summary redacts secrets (D17, criterion 15).
2. Every app sends HSTS, CSP, `X-Content-Type-Options: nosniff` and `Referrer-Policy`, and no `X-Powered-By` (D17). web and cms-admin also send `Permissions-Policy` and `X-Frame-Options: DENY`, with the same values (D17). Each app's CSP: `docs/apps/<app>/RULES.md`.

## Client IP and rate limits (D7)

Applies to flows: `sign-in`, `password`, `two-factor-setup`, `owner-setup`, `reviewer`, `backups`, `public-site` (every rate-limited route).

1. `TRUST_PROXY_HOPS` (default `1`), never `true`; `CF-Connecting-IP` through `CLIENT_IP_HEADER` when Cloudflare is in front (D7).
2. Rate limits key on the real IP **and** the account or email (D7, criterion 8).
3. The web BFF derives the visitor IP by the same rules and sends cms-api exactly one `X-Forwarded-For: <ip>`, so limits stay per visitor, never per web pod (D7).

## Human check (D25)

Applies to flows: `sign-in`, `owner-setup`, `password`, `reviewer` (its entry route joined the D25 list, D30).

1. Only cms-api holds `TURNSTILE_SECRET_KEY` and calls siteverify; no frontend env, build argument, bundle or server holds it (D25, criterion 30).
2. Each route of the D25 list is marked with `RequireHumanCheck(<form id>)` of the cms-api `human-check` module; the check runs after the rate limit and before the request schema, any credential check or database read, and fails closed (D25, criterion 29).
3. Form ids, the body field `turnstileToken` and the two error codes are defined once on each side (cms-api `human-check`, `@abyss/form-commons`) and kept equal by the contract tests against `apps/cms-api/content/public-constants.json`; never a literal in a form, a client or a route.
4. Frontends reach Turnstile only through `@abyss/form-commons/human-check`; a form sends one token per request and calls `resetTurnstile` after each request that sent one; a token is never stored, logged or put in a URL (D25).
5. Logs of a refused check hold the route and the error code, never the token (D25).
6. A production cms-api never starts with the always-pass test secret unless `ALLOW_TURNSTILE_TEST_SECRET=smoke` (smoke stack only), nor with a real secret and no `TURNSTILE_EXPECTED_HOSTNAME` (D25, ADR 0027 Decision point 5).

## Browser tokens and CSRF (D14)

Applies to flows: `sign-in`, and every flow used from cms-admin (each sends the Bearer token).

1. The refresh cookie is accepted only on `/api/v1/auth/refresh` and `/logout`, and only with `Origin` in the allowlist (D14).
2. cms-admin keeps the access token in memory and sends it as a Bearer header; the web browser holds no token at all (D14, D21).
3. cms-admin stays on its own subdomain, so XSS in public content cannot run in the admin origin (D14).
4. The reviewer pass cookie (canonical "Reviewer session") is set and accepted only under `/api/v1/reviewer`, and `POST /reviewer/pass/token` and `DELETE /reviewer/pass` accept it only with `Origin` in the allowlist, checked before any database read; it is never accepted on `/auth/*`, and the refresh cookie never on `/reviewer/*`; the reviewer access token follows rule 2 (D14, D30).

## Form inputs (form-commons)

Source request (user 2026-12-08): "all input component support inject tailwindcss class with class merge".

1. Every input of form-commons (each form-bound input in `components/forms` and each input control in `components/ui`) takes two optional class props: `className` styles the control itself (the input, text area, select, checkbox, switch, editor frame, media frame) and `fieldClassName` the field around it (label, description, error). An input with no field around it takes `className` only.
2. Each is merged after the component's own classes with the package's `cn` (Tailwind class merge), so a caller's class wins over a default of the same kind (`max-h-96` replaces the default `max-h-*`) and the other defaults stay. No caller needs `!important`, and no component joins classes by string concatenation.
3. A component whose `className` today styles its outer field (checkbox, switch, media input) moves that to `fieldClassName`, so the two props mean the same on every input; the in-repo callers move in the same change.
4. Classes are for layout and size (width, height limits, spacing, grid span). Colour, radius and shadow still come from theme tokens through the token class names (D23, "Design tokens and themes" above), never a raw value in a class.

## Richtext (D13)

Applies to flows: `content-editing`, `public-site`, `richtext`.

1. Sanitize richtext on the server when it is written (`sanitize-html` allowlist) and again on web when it is rendered (DOMPurify, inside `HTMLParser` only, D34) (D13, criterion 14).
2. No global "XSS pipe" that rewrites all input (D13).

## Showing text (D34)

1. In cms-admin, web and form-commons, text reaches the screen in one of two ways only: a React expression `{...}` (escaped by React), or `<HTMLParser content={...} component="..." />` of the web lib (WEB-15) for HTML; `component` names the element that wraps the result, `div` when left out (D34).
2. No `dangerouslySetInnerHTML`, anywhere, for any value; `pnpm lint` fails on it (D34).
3. Only the `HTMLParser` module imports DOMPurify or `html-react-parser`; no other module sanitizes or parses HTML for display; `pnpm lint` fails on any other import (D34).

## Health routes

Every app keeps these rules: cms-api (API-3), cms-admin (ADM-12), web (public-site PS-8); user 2026-11-24, Q-HL1..Q-HL7 answered by the user the same day. What each app's `/health/ready` checks and how the proxy routes its paths: those three requirements.

1. Each app serves `GET /health`, `GET /health/live` and `GET /health/ready` at its server root, outside any API prefix; the paths are named once, in the module that owns them.
2. `/health` and `/health/live` answer 200 `{"status":"ok"}` while the app process runs. They call nothing: no database, no other app, no cache, no session read; a slow or down dependency never fails them.
3. `/health/ready` checks the app's one dependency within 2 s: 200 `{"status":"ok"}` when it answers, 503 `{"status":"error"}` when it fails or times out. cms-admin and web check cms-api through its `/health/live` on its in-cluster address (Q-HL3, user 2026-11-24); only cms-api's own check reaches the database.
4. Only `/health` is public (Q-HL1, user 2026-11-24). `/health/live` and `/health/ready` are for callers inside the cluster only (pod probes, the apps that check each other, in-cluster monitoring). The proxy never forwards them from outside, on any host: Traefik answers both (trailing slash included) itself with 403 through an `ipAllowList` middleware that admits no public source, ahead of every app route (Q-HL2, user 2026-11-24; the route and middleware: `docs/deployments/traefik.md`). One app per host has the public `/health`: the web on `<domain>`, cms-api on `admin.<domain>`; cms-admin's `/health` is reachable only inside its pod (Q-HL7, user 2026-11-24; API-3, ADM-12, PS-8).
5. Every answer: `Content-Type: application/json`, `Cache-Control: no-store`, the app's D17 headers, the body `{ status }` only (no version, host name, uptime or error text; the same on every stack); `HEAD` gets the same status with no body; a trailing slash is tolerated; any other path under `/health/` keeps the app's 404. No credentials, no cookie set, no per-request log line, no rate limit of its own. **Not implemented** in cms-admin for the log line: `nginx.conf` does not turn the access log off for its health routes.
6. Pod probes: liveness `GET /health/live` on every app; readiness `GET /health/ready` on cms-api, `GET /health/live` on cms-admin and web, so a cms-api outage never takes them out of service (they keep serving their own pages and error states) (Q-HL4, user 2026-11-24). A probe path change ships in the same deploy commit as the image that serves it, with a `patch-<app>-<repo version>.md` note.

## Untrusted input (D28)

1. A cms-api route reads its path parameters, query and body only through its request schema, checked before the use case; a frontend or BFF check never replaces it (D28 point 1).
2. Every string, array, number and body in a request schema has its cap from a named constant (`canonical-values.md` "Input caps"); a new content field type adds its value cap in the field type registry (D28 point 2).
3. The shared string check of cms-api refuses U+0000 and lone surrogates in every request string, `json` values included (D28 point 3).
4. A `like` / `ilike` term goes through the one shared escape function of cms-api; never a second copy (D28 point 4).
5. In cms-admin, web and form-commons: no `dangerouslySetInnerHTML` ("Showing text" above, D34); no `innerHTML`, `eval` or `new Function` with any data; a link from content or input passes the app's one safe-link check before it becomes an `href` (D28 point 4).
6. An error body or log line of a refused input names the field path and the code, never the value; a malformed input never causes a `500` (D28 point 5).
7. A new form, field or route adds its rows to [input-inventory.md](reference/input-inventory.md) and its route to the probe set in the same task (D28 point 6, criterion 32). The probe set is `apps/cms-api/test/fixtures/WriteRouteProbes.fixture.ts` for cms-api write routes and `apps/web/test/BffHostileValues.test.ts` for BFF routes; a route without an entry there fails its test.

## Design tokens and themes (D23)

- Every colour, radius, shadow and duration value lives once, in form-commons `src/styles/tokens.css`: primitives (raw scales, never used by components), then semantic tokens per theme (`:root` default, `[data-theme='<name>']` blocks); `theme.css` maps semantic tokens to Tailwind names. Apps and form-commons components read semantic tokens only.
- An app picks its theme with `data-theme` on `<html>` (cms-admin: `boardui`; web: its light or dark site theme, the visitor's choice, web WEB-14). A new semantic token gets a value in every theme block, the default equal to the look the default apps have today.

## Versions, change log, DevOps patches

1. Every release has a [CHANGELOG.md](../../CHANGELOG.md) entry with the repo version, the version of each deployed app, and its features, changes, fixes and DevOps patches ([FLOW.md](FLOW.md) "Versions and change log").
2. An app's version changes only in a release that changes that app; `base-config`, `form-commons` and `ab-slider` change only when they are released themselves.
3. A change that needs the deploy repo to change updates `docs/deployments/` to the new target state and ships a `patch-<name>-<repo version>.md` in the doc folder of its app, flow or module. Never describe a DevOps change only in a patch, or only in `docs/deployments/`.
4. An app reaches production only through its app tag `<app>@<x.y.z>` on `main` (D29): never moved, deleted and re-pushed, or reused for another commit; a fix ships as a new version and a new tag.
