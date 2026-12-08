# input-avatar-menu summary

## Overview
Signed-in users see their account avatar in the site header menu and on their profile page in cms-admin. Owners, admins and editors can set or remove their own avatar from a File Library image; reviewers cannot. Bulk create and the schema import paste box get a CodeMirror JSON editor.

## Sub-features
- Form inputs: CodeMirror JSON editor on bulk create and the import paste box; height limits per input; shared className and fieldClassName merging (IAM-1 to IAM-5, DR1, DR2).
- Account avatar in the API: GET /auth/me and the session read carry the avatar as url and thumbnailUrl, or null; PATCH /auth/me sets or removes it by public media uuid; the avatar file is a media reference source (IAM-6 to IAM-8, IAM-12, IAM-15).
- Avatar in cms-admin: Avatar component with initials fallback, user menu thumbnail, profile page change and remove (IAM-9 to IAM-11).
- Web header: avatar button with a dropdown of name, email, role and Sign out; the web media origin is set on the dev and smoke stacks, with an http origin only under the test-stack opt-in (IAM-13, IAM-14, IAM-16).

## Structure
- apps/cms-api: access core (JWT guard moved), media live-image lookup and reference sources, account avatar column and endpoints.
- apps/cms-admin: user menu, profile page, avatar buttons, admin contract test.
- apps/web: session avatar, header menu, media origin check.
- packages/form-commons: CodeTextarea, RichtextInput, JsonInput, JsonCodeEditor, Avatar, classes merging.
- apps/e2e: avatar across apps and registry specs.
- docs: account-profile flow spec, media spec, env vars, deployment and module docs; CHANGELOG, compose and dev-stack scripts.

## Commits
Base e1428cc6 to head 78449c2c.
Feature commits from c2f38728 to 78449c2c (about 40, including fixes and e2e tests). Head: 78449c2c.

## Fixed issues
- IAM-A-qc#2: form-commons typecheck failed with two TS2375 errors in JsonInput.tsx under exactOptionalPropertyTypes.
  - Problem: `pnpm typecheck` failed, blocking CIAM-A-5 and CIAM-A-13.
  - Impact: the monorepo typecheck gate exited 2.
  - Root cause: optional props of JsonCodeEditorProps and TextAreaInputProps did not accept an explicit undefined.
  - Fix applied: added `| undefined` to those optional props; typecheck passes.

## Open follow-ups
- Avatar upload from the picker (AP-3), see features.md Follow-ups.
- cms-api echoes part of the request body in its invalid-JSON 400 message.
- Confirm the editor web sign-in refusal (BFF_PRIVILEGED_ACCOUNT) is intended.
