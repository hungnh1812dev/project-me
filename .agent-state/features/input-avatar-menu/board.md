# input-avatar-menu board

Base: e1428cc662274c51eca3862baaa93de337358a03
Size: large - 16 tasks in three phases, 3 apps and 1 package, a migration, CodeMirror and six security gates
Breaks: after IAM-5, after IAM-8, after IAM-11
Type: Feature
Plan: tasks/plan.md "Feature input-avatar-menu"; phases and tasks: tasks/todo.md "Feature input-avatar-menu"
Spec: docs/flows/account-profile/, global RULES "Form inputs (form-commons)", content-editing CE-4 and CE-8

## Phase 1: Form inputs (checkpoint IAM-A)
Phase checks: qc pass · security pass
Checkpoint: passed 2026-12-08
- [x] IAM-1 className on the control and fieldClassName on the field for checkbox, switch and media inputs - done c2f38728 (qc pending, checkpoint IAM-A)
- [x] IAM-2 Every other form-commons input and control takes merged className / fieldClassName - done 63d181cf (qc pending, checkpoint IAM-A)
- [x] IAM-3 JSON and richtext inputs grow with their content between token limits - done a1d96f8e (qc pending, checkpoint IAM-A)
- [x] IAM-4 JsonCodeEditor: CodeMirror JSON editor loaded on demand (security gate) - done b08d02d0 (security pass; CSP nonce at tier 3 at checkpoint IAM-A)
- [x] IAM-5 JSON input editor option; bulk create and the import paste box use the code editor - done e68ca5e7 (qc pending, checkpoint IAM-A)

## Phase 2: Account avatar in cms-api and cms-admin (checkpoint IAM-B)
Base: 7e58c964e1594c27c5db97d54edc4bd1ea986c4e
Phase checks: qc pass · security pass
Checkpoint: passed 2026-12-08
- [x] IAM-6 cms-api media: live-image lookup and registered reference sources (security gate) - done f6bedd22
- [x] IAM-6A cms-api: the JWT guard and AuthenticatedRequest move to access core, so media no longer imports identity (security gate) - done 331329f5
- [x] IAM-7 cms-api identity: accounts.avatar_media_id and avatar in GET /auth/me (security gate, migration, Deps IAM-6A) - done 3619d100 (migration deploy check at checkpoint IAM-B)
- [x] IAM-8 cms-api identity: PATCH /auth/me sets or removes the caller's own avatar (security gate) - done 80e1687a
- [x] IAM-9 form-commons Avatar with the initials rule; cms-admin user menu uses it - done 5af8d5d7 (qc pending, checkpoint IAM-B)
- [x] IAM-10 cms-admin current user avatar, setAvatar call and user menu image (security gate) - done b3cfd984 (qc pending, checkpoint IAM-B)
- [x] IAM-11 cms-admin profile page avatar area: change and remove - done 12d68848 (qc pending, checkpoint IAM-B)

## Phase 3: Web account menu (checkpoint IAM-C)
Base: bcc4912a313cdf7b18d0391845fe4918434995a1
Phase checks: qc pass · security pass
Checkpoint: passed 2026-12-08
- [x] IAM-12 web session read carries the account's avatar - done 726b0399
- [x] IAM-13 web header avatar button and account dropdown - done f61682df
- [x] IAM-14 web accepts an http media origin only with the test-stack opt-in (ui-builder; security gate) - done 27c903bc
- [x] IAM-15 web session sends the avatar only on an allowed image origin (ui-builder) - done 7d17b8af
- [x] IAM-16 dev and smoke stacks name their local media origin for web (core-builder; deps IAM-14) - done ac794ed6

## Direct requests
- [x] DR1 Remove the no-autofocus lint failure in the bulk create dialog - done 503c9489
- [x] DR2 Fix form-commons lint failures (no-autofocus, effect dependency) - done bcc4912a

## Built
- IAM-16: dev stack and smoke compose set the web media origin to the admin origin with the http opt-in; the smoke header check asserts the web CSP holds it; deploy docs list the opt-in as never set.
- IAM-15: web session passes the avatar only when url and thumbnailUrl are both on an allowed image origin; otherwise null.
- IAM-14: WEB_MEDIA_ORIGIN accepts an http origin only when ALLOW_HTTP_MEDIA_ORIGIN is smoke; any other opt-in value fails the start; https unchanged.
- IAM-13: signed-in header shows a 36 px avatar button opening a dropdown with name, email, role and Sign out; sign-out failure alert stays next to it.
- IAM-12: GET /api/v1/session (and login answers) user carries avatar { url, thumbnailUrl } or null; other shapes read as null.
- DR2: form-commons lint findings cleared with reasoned lint exemptions on each line; autoFocus prop kept, no caller changes.
- DR1: removed autoFocus from the bulk create JSON editor; the dialog no longer focuses the editor on open (lint fix).
- IAM-1: CheckboxInput, SwitchInput and MediaInput take fieldClassName (field) and className (control), both merged with cn after the defaults.
- IAM-2: CodeTextarea takes className on its frame, RichtextInput gains className, FormAlert joins classes with cn; the rest already merged.
- IAM-3: four height tokens; CodeTextarea and RichtextInput frames grow with content between their limits; JsonInput ignores rows; cms-admin callers moved from rows to classes.
- IAM-4: JsonCodeEditor, a CodeMirror 6 JSON editor in its own lazy chunk; readCspNonce moved to Security.constants.ts; --code-syntax-* tokens.
- IAM-5: JsonInput editor="code" option; bulk create and the schema import paste box use the code editor.
- IAM-11: profile page avatar (large Avatar, Change avatar through MediaPickerDialog with images only, Remove while set); saves at once through session.setAvatar; inline error on failure; buttons hidden for reviewers and roles without media read. Upload from the picker is a follow-up.
- IAM-10: CurrentUser carries the account avatar (url, thumbnailUrl or null); Auth.api setAvatar sends PATCH /auth/me; the user menu shows the thumbnail with initials as fallback.
- IAM-9: form-commons Avatar (initials while loading or on failure, decorative image) and initialsOf moved there; the cms-admin user menu trigger renders it, hover dims the button.
- IAM-8: PATCH /auth/me sets or removes the caller's own avatar by public media uuid (or null); reviewers refused; a file that is not a live image gives 422 AVATAR_NOT_AN_IMAGE.
- IAM-7: nullable accounts.avatar_media_id (FK to file_library, set null on delete, indexed); GET /auth/me returns avatar { url, thumbnailUrl } or null; the avatar file is a media reference source (delete answers 409 while in use).
- IAM-6A: JwtAuthGuard, AuthenticatedRequest and JWT_STRATEGY_NAME moved to access core; media no longer imports identity.
- IAM-6: MediaImagesService.findLiveImage (live image url and thumbnail by internal id) and MediaReferenceSources, so delete and purge honour files that other modules register as in use.

## Notes
- Phase IAM-A checklist (CIAM-A-1 to CIAM-A-12) is drafted in tasks/plan.md.
- Pre-existing red test fixed as FX7 (25a1d93e).
- Pre-existing `pnpm typecheck` failure in apps/e2e (seen at e68ca5e7): bug fix FX pending, then phase IAM-A checkpoint checks.
