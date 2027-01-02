# Documentation review report and open defects

Date: 2027-01-01. Branch: `feature/activity-stats`. Last commit of the review: `3c398243`. Nothing pushed (the remote branch shows `[gone]`).

This file is the hand-over for fixing what the review found. The per-group detail is in `progress-*.md` beside it.

## 1. What was done

- Every current doc was reviewed against the source code by 10 parallel reviewers. Only `.md` files changed; no code, config or test changed.
- Commits, in order: the diagram commits up to `1b001a47`, then `7ab6cf31`, `a26bc8e9`, `b07ddd1d`, `b8a39d9e`, `ea4c0a28`, `f3117f26`, `0ac34899`, `d6cb38a6`, `d34126cb`, `3c398243` (identity, content, audit, web flows; global reference; global and apps; cms-api modules; UI modules; deployment; READMEs).
- Checks after the work: all 52 Mermaid blocks parse; `.claude/bin/module-index --check` and `.claude/bin/feature-close --check` print nothing. No tests or builds were run by the lead or the reviewers (the husky commit hook ran its own build and prettier).
- Incident: a reviewer's `grep -r` over `apps/` matched `apps/web/.env` and printed one commented line (`# NEXT_PUBLIC_ADMIN_URL=`). Use `git grep`, or `--exclude='.env*'`.

## 2. How to work on the fixes

- Read first: `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS-SETUP.md`, `docs/global/RULES.md`, then the `RULES.md` of the app and flow touched.
- Never touch `.env*` files (`.env.example` is allowed). Ask before deleting a file.
- A bug where the spec stays as it is: `BugFixed`, branch `fixed/<slug>`, commit `fix(<app>): ...`. A fix that changes the spec is not `BugFixed` (`.claude/skills/change-types`).
- Ask before committing (the earlier permission to commit alone covered the documentation work). No `Co-Authored-By` or AI attribution in commit messages.
- When a fix closes a gap: remove its "Not implemented" mark, update the module doc, add the `CHANGELOG.md` line under `## Unreleased`, run `graphify update .` and `.claude/bin/module-index` (`--check` prints nothing).
- Line numbers are as of `3c398243`.

"Location checked" below means the lead re-opened or searched that place after the reviewers finished. It does not mean the behaviour was reproduced: nothing was run.

## 3. Defects: security and access (do these first)

| # | Defect | Where | Requirement | Suggested fix | Status |
|---|---|---|---|---|---|
| S1 | A reviewer who enters again holds two seats for 5 minutes: the replaced session gets `ended_at` but no `seat_released_at`. The same `updateMany` also rewrites `ended_at` of sessions already ended. | `apps/cms-api/src/modules/reviewer/adapters/PrismaReviewer.repository.ts:82-98` (`endSessions`); rule in `reviewer/domain/ReviewerAdmission.rules.ts` `admitReviewerEntry` | RV-4, RV-5 | Set `seatReleasedAt` for replaced sessions, and update only open ids. Check `leave` first: it uses the same method and must keep the release delay. Add a test. | Location checked; found twice independently |
| S2 | Public-route body cap (16 KiB) and `text` / `string` / `richtext` / `json` value caps are not enforced. U+0000 and surrogate refusal exist for reviewer requests only. | `apps/cms-api/src` (no such constants); value parsers in `content-engine/domain/field-types/ValueParsers.rules.ts` | D28; `docs/global/reference/canonical-values.md` "Input caps" | A feature-sized change: plan it, do not patch. | Absence checked |
| S3 | Closed `POST /setup/owner` without a valid Turnstile token answers the human-check error, not 404, so the route's state is not hidden. | `identity/http/OwnerSetup.controller.ts:63-71`, `human-check/http/HumanCheck.guard.ts` | D1, `docs/flows/owner-setup/RULES.md` rule 3 | Check the closed state before the human-check guard. The docs now describe the current order. | Location checked |
| S4 | Owner setup attempts refused by rate limit, human check, body validation or taken email are not audited. | `identity/application/owner-setup/OwnerSetup.service.ts:75-135` | D15, `docs/modules/owner-setup.md` rule 6 | Record the refusal; no token, password or email value in metadata. | Reported |
| S5 | `GET /reviewer/sessions` and `PUT /reviewer/settings` authenticate before the feature switch is read. | `reviewer/http/Reviewer.controller.ts:175-205` (no `ReviewerFeatureGuard`) | D2a, reviewer rule 3 | Put `ReviewerFeatureGuard` before `JwtAuthGuard` on both. | Location checked |
| S6 | A library image `src` in richtext has no length cap (external images have one). | `content-engine/domain/field-types/RichtextSanitizer.rules.ts:103` `isAllowedImageSrc`; `apps/web/src/lib/html-parser/HTMLParser.rules.ts` `isAllowedImage` | `docs/flows/richtext/RULES.md` rule 3 | Apply `RICHTEXT_URL_MAX_LENGTH` in both. | Location checked |
| S7 | The lint allows `dangerouslySetInnerHTML` in `src/lib/html-parser/**`. No code uses it. | `packages/base-config/src/HtmlRendering.eslint.ts:10` | D34 says nowhere | Remove the default exemption, or amend D34 (user decides). | Location checked |

Progress (branch `fixed/security-access-gaps`): S1, S3, S5, S6, S7 fixed (S7: exemption removed for the attribute; the package imports stay allowed in the renderer folder). S4 fixed for invalid values and a taken email; attempts refused by the rate limit or the human check stay unaudited by user decision 2027-01-01 (`docs/modules/owner-setup.md` rule 6). S2 fixed by feature `input-hardening` (branch `fixed/input-hardening`, tasks IH-1..IH-6).

> **Status 2027-01-02** (branch `fixed/doc-review-defects`, on top of `fixed/input-hardening`)
>
> - **Fixed:** B1–B6, B8–B11, B13–B16; B12 (focus between sections, 44 px controls in the content, the missing reveals); U1, U3, U4; U2 for the status tiles; L4, L5; T2, T3, T6 (the comment), T8 (`deleteSingle`, the menu comment). Later the same day: U2 (change password), L1–L3, T6 (`E2E_API_BASE_URL`: the admin origin is right, the example file was wrong), T9, T1 (script deleted), T4 and T5 (in the `.claude` submodule).
> - **Spec changed instead of code:** B7 (commit 77b0e20c of 2026-12-20 made the period chips plain and kept the print alignment on purpose).
> - **Spec changed and guarded by shared test cases:** L6 (`PageMetadataCases.json`, read by the tests of both apps; user 2027-01-02).
> - **Open:** none in sections 3 to 6; section 7 is feature work.
> - **Not a defect:** T7 (`web.md` says production honours it, and deploy config never sets it), `BULK_NOT_COLLECTION` of T8 (a documented 400 of the bulk routes, kept as the service's own check), the 36 px theme button (PS-16 says 36 px).

## 4. Defects: behaviour

| # | Defect | Where | Requirement | Suggested fix |
|---|---|---|---|---|
| B1 | Status filter is offered to callers who read published copies (reviewer); the API answers 400. | `apps/cms-admin/src/views/collection-list/useCollectionList.ts:78-81`; `CollectionListPage.tsx:122` hides the column | CE-21 | Build the filter from the same condition as the column. |
| B2 | The unsigned `integer` input accepts negative numbers; the API refuses. | `apps/cms-admin/src/features/content/fields/Field.registry.tsx:134` | CE-2 | Set the minimum from `unsigned`. |
| B3 | A required enumeration still offers the empty choice. | same file, `EnumerationField` line 110-125 | CE-2 | Hide the choice once required and filled (read CE-2 first). |
| B4 | Sorted lists break ties by row id ascending, not `updatedAt` descending. | `documents/domain/ListQuery.rules.ts:131`, `documents/adapters/KyselyDocument.repository.ts:124-129` | CE-20 | Append the default order before the id tiebreak. |
| B5 | Browser back/forward leaves unsaved schema-builder work without a prompt. | `apps/cms-admin/src/components/layouts/LeaveGuard.tsx` (only `beforeunload` and in-app links) | SB-13 | Needs a history blocker; `BrowserRouter` has none, so plan it. |
| B6 | Audit log page has no actor type filter and no single reviewer session filter (the API accepts both). | `apps/cms-admin/src/views/audit-logs/AuditLogFilters.tsx` | SA-3 | Add the two filters. |
| B7 | CV-B: role period is a plain chip; print keeps the right-aligned period and live link. | `apps/web/src/views/cv-type-b/work-experiences/WorkExperienceSection.tsx`, `section/Section.tsx`, `featured-project/FeaturedProjectSection.tsx` | PS-13 | UI change; check the spec wording. |
| B8 | Suspected, not run: `/cv/x/y` gets the CV headers but no robots meta tag. | `apps/web/src/app/[...unknownPath]` | PS-5 | Reproduce first. |
| B9 | About me: "All projects" link disappears with 2 or fewer projects. | `apps/web/src/views/about-me/more-projects/MoreProjectsSection.tsx` | about-me SPEC line 82 | Render the link outside More projects. |
| B10 | About me: equal `sortOrder` orders by latest publish, not creation. The code comment saying otherwise is wrong. | `documents/application/Publish.service.ts` (~128); `apps/web/src/features/about-me/AboutMe.rules.ts` | about-me SPEC line 88 | Order by a creation value, or change the spec. |
| B11 | About me: hardcoded words "Sample document", "Role", "What the API answers", screen-reader "to". | `apps/web/src/views/project-personal/blocks/` | WEB-3 | Move to CMS or built-in text. |
| B12 | About me: focus not moved when entering from another section; some targets under 44px; hover, press and phone menu do not use motion; not every text block reveals. | `AboutMePageShell.tsx` and about-me views | about-me SPEC line 161 and accessibility rules | UI pass. |
| B13 | ab-slider: progress rings ignore reduced motion. | `packages/ab-slider/src/controls/SliderProgressRings.tsx` | AS-15 | Do not autoplay under reduced motion. |
| B14 | ab-slider: `useAutoplay` `pause()` / `toggle()` lose the remaining time. | `packages/ab-slider/src/controls/useAutoplay.ts` | AS-33 | Keep the remaining time. |
| B15 | ab-slider: `SliderCounter` stays visible when the slider is inactive. | `packages/ab-slider/src/controls/` | acceptance 7 of the ab-slider SPEC | Hide when inactive. |
| B16 | ab-slider, suspected: `AutoplayIndicator` outside the root unmounts on focus out. Virtual slides' `aria-label` counts window slots, not items. Web `MoreProjects` passes only previous/next labels. | `AutoplayIndicator.tsx`, `engine/Layout.ts`, web `MoreProjectsSection.tsx` | accessibility | Reproduce first. |

## 5. Defects: UI rules, layering, operations

| # | Defect | Where | Rule |
|---|---|---|---|
| U1 | Toast exit fade is 150 ms, spec says 200 ms. | `packages/form-commons/src/styles/theme.css:108` | ADM-8 |
| U2 | Status tiles use another radius and have no icon square; change password page is not an Auth Card. | `apps/cms-admin/src/views/status/` | ADM-18 |
| U3 | Document panel header has no blur and can wrap at 375 px (from CSS classes, not seen in a browser). | `apps/cms-admin/src/views/document-edit/DocumentPanelHeader.tsx:55-57` | CE-18 |
| U4 | cms-admin health routes write access log lines. | `apps/cms-admin/nginx.conf:32-50` | global RULES "Health routes" 5 (add `access_log off`) |
| L1 | App shell imports `features/`; the lint does not cover `components/`. | `apps/cms-admin/src/components/layouts/{AppShell,SideMenu,UserMenu}.tsx` | cms-admin layers |
| L2 | A `features/` file imports from `components/`; no guard. | `apps/web/src/features/site-theme/ThemeButton.tsx:3` | web layers |
| L3 | `access`, `content-engine`, `media`, `security-audit` facades export adapters; unguarded. | each module's `index.ts` | `docs/apps/cms-api/RULES.md` line 28 |
| L4 | `test-support` is missing from the module edge list. | `apps/cms-api/test/architecture/ModuleEdges.constants.ts` | architecture guard |
| L5 | `proxy.ts` comment names `/api/`, not `BFF_BASE_PATH`; the WEB-13 guard skips `SITE_CONTROL_TEXT`. | `apps/web/src/proxy.ts:51` | web RULES CSP, WEB-13 |
| L6 | cms-admin keeps its own `metadata` check with copied constants (a contract test keeps them equal). | content-editing SPEC line 130 | CE-24 as worded |

## 6. Tooling, scripts and agent configuration

| # | Problem | Where |
|---|---|---|
| T1 | **Do not run.** Stale script that would overwrite `apps/e2e/affected/spec-source-files.json` in another shape. Remove or update it (deleting needs the user's yes). | `scripts/e2e-affected/build-spec-source.mjs` |
| T2 | Dead branch in `changedFiles`. | `scripts/e2e-affected/select.mjs` |
| T3 | Demo summary tells the user to open web and choose "Reviewer access"; web has no such entry. | `scripts/dev-stack.sh:364` |
| T4 | Skill calls `pnpm e2e:affected ... --list`; there is no such flag and the package script passes `--run`. Ask before editing agent config. | `.claude/skills/test-tiers/SKILL.md:57` |
| T5 | Skill names `scripts/release.sh spec`; the subcommands are `changes`, `bump`, `tag`, `publish`. Same rule. | `.claude/skills/change-types/SKILL.md:53` |
| T6 | "Generated secrets" comment omits `WEB_SESSION_SECRET`, `WEB_BFF_PROOF_SECRET`; `E2E_API_BASE_URL` is on `domain.localhost` while `dev-stack.sh` uses the admin origin (which is right is not confirmed). | `apps/e2e/.env.example`, `apps/e2e/src/E2e.env.ts` |
| T7 | Web honours `WEB_REVALIDATE_SECONDS` in production; docs only say never to set it. Possibly intended. | `apps/web/src/config/env/Server.env.ts:198` |
| T8 | `deleteSingle` is unused (the UI offers no delete for a single type). A comment says "System settings" for an item in Utilities. `BULK_NOT_COLLECTION` looks unreachable. | `cms-admin/.../Content.api.ts:287`, `useSchemaBuilderNavItems.ts`, cms-api documents |
| T9 | `DECISIONS.md:79` and `docs/apps/cms-admin/RULES.md:24` were reported as citing ADR 0015 for jitless Zod, which the ADR does not mention. Re-check. | docs |

## 7. Requirements not built (feature work, not bug fixes)

| Item | Note |
|---|---|
| D15 `database` activity recorder | `documents/Documents.module.ts:31-62` binds only the no-op recorder |
| D28 input caps | see S2 |
| RM-7, RM-8, sign-in acceptance 12-15 | Remember me, WebKit e2e |
| Enumeration narrowing guard | `content:generate` writes no check when a field becomes an enum or loses options (`content-engine/domain/SqlGenerator.rules.ts`); 0017 was written by hand. **Done 2027-01-02** (CM-19, feature enum-options-guard) |
| AE criterion 15 checklist row | blocked by Q-AE20; AE-11 now rules it out, so the spec text should change |
| Success criteria row 14 | no browser test sends an executable payload to the public web |
| Open spec questions | Q-AE*, Q-PM*, Q-AM*, Q-HN4..6 (user decides) |
| CV-B mock and seed | avatar is `null`, seed uploads no media; `technologies` label stored but never shown |
| RM-5 tab order | human-check field sits between checkbox and submit in `LoginPage.tsx`; focus behaviour not tested |

All "Not implemented" marks in the docs: `git grep -ni "not implemented" -- docs ':!docs/adr'`.

## 8. What the review did not prove

Do not treat these as verified to the line.

- `api-contract.md`: some response shapes, per-operator filter behaviour, several error codes, bulk item results and the presence answer.
- `success-criteria.md`: cited test files and titles exist; test bodies were not read. Nothing was run.
- `canonical-values.md`: some limits checked by constant value only. `env-vars.md`: Cloudinary folder behaviour and whether the stack scripts set every e2e key. `project-structure.md` and `capability-map.md`: checked by examples. `input-inventory.md`: most rows are empty by design.
- Content flows: CE-12/CE-15 masks and rate limits, the CE-17 hidden-type guard, CE-18 publish/unpublish enable rules.
- Web flows and app docs: sign-in text field list, WEB-10 log wording, REST link-only and owner-only details, migrations 0017 and 0025-0031, drawer and print styling.
- Reviewer and audit: chart hover and focus, matrix cells, GraphQL field masking (RV-9), component-level sensitive fields, BFF call order (SA-15).
- Deployment docs: BFF-proof audit origin, owner-setup 401/404 answers, some UI labels, web.md section 8 items 3 and 5.
- Not checkable from code: history and rationale, Traefik, cluster, GitHub, R2 and provider state, contrast and visual criteria, Radix / dnd-kit / TipTap runtime behaviour, timing claims.
- Diagrams were syntax-checked, not looked at rendered.
