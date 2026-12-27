---
flow: account-profile
replaces: 
summary: The signed-in account's own avatar (set on the cms-admin profile page) and the avatar account menu on cms-admin and web
---

# Account profile: spec

Part of the [project spec](../../../SPEC.md). Flow `account-profile`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

Source request (user 2026-12-08): "support avatar for account profile" and "on web, after login should show icon and dropdown menu same as admin app".

A signed-in account picks an image as its avatar on the cms-admin profile page (`/settings/profile`) and can remove it. The avatar, or the account's initials when it has none, is the button of the account menu at the top right of cms-admin and, after sign-in, of the web header; on both apps that button opens a dropdown with who is signed in and the account actions.

Endpoints: [api-contract.md](../../global/reference/api-contract.md) row "Auth" (`GET /auth/me`, `PATCH /auth/me`). Column: [data-model.md](../../global/reference/data-model.md) `accounts.avatar_media_id`.

## Requirements

New requirements of this flow have ids `AP-<n>`.

- **AP-1 Stored avatar (cms-api `identity`; high-risk path, security gate).** An account has at most one avatar: a reference to one live image of the File Library (`accounts.avatar_media_id`, nullable; Q-AP1). The avatar is never a copy of the file and never a URL the client sends.
  - `GET /auth/me` adds `avatar`: `{ id, url, thumbnailUrl }` of that image (its public media id and the media URLs the File Library gives), or `null` when the account has none or the image is no longer live. The field is additive; nothing else in the answer changes.
  - `PATCH /auth/me` with `{ avatarMediaId: <public media id> | null }` (the uuid the File Library API gives a file as `id`, never the internal row number) sets or removes the caller's own avatar, and only its own (no account id in the path or body). Any other key, or a value that is neither a uuid nor `null`, answers `400 INVALID_REQUEST`. A media id that is unknown, deleted, outside the caller's media read scope or not an image answers `422` with one code (`AVATAR_NOT_AN_IMAGE`, listed in the API contract). The caller must be allowed to read media (the permission the File Library picker needs, D3; in practice owner, admin and editor), else `403`; a reviewer session is refused like every reviewer write (Q-AP3). The answer is the same body as `GET /auth/me`.
- **AP-2 Avatar and the File Library (cms-api `media`; high-risk path).** An image that is some account's avatar counts as in use: `DELETE /media/:id` refuses it with `409 MEDIA_IN_USE`, as for a file a document references. Replacing the file in place (`PUT /media/:id/file`) keeps the avatar on the same row, so it shows the new image. The File Library lists avatar images like any other file.
- **AP-3 Profile page (cms-admin `views/profile`).** The read-only profile page gains an avatar area above the name: the current avatar (or the initials, AP-5) at a large size, a "Change avatar" button that opens the File Library picker of the media field, limited to images, with the current avatar marked (upload from the picker works as there), and a "Remove avatar" button while an avatar is set. A pick or remove saves at once with `PATCH /auth/me`; on success the page and the user menu show the new avatar without a reload and a success toast shows; on failure the avatar stays as it was and the error shows on the page (cms-admin copy). An account that cannot read media sees the avatar but neither button. Buttons follow `ui-direction` (Remove is a destructive-style secondary action).
- **AP-4 cms-admin user menu (cms-admin `components`).** The 36 px round button of the user menu (cms-admin SPEC "BoardUI look", header) shows the avatar image (its `thumbnailUrl` when set, else `url`), cropped to the circle; with no avatar, or when the image fails to load, it shows the initials as today. The image is decorative (empty `alt`); the button keeps its accessible name. The dropdown is unchanged.
- **AP-5 One avatar component (form-commons `ui`).** Both apps draw the avatar with one form-commons component: an image with the initials as fallback (shown while the image loads and when it fails), in sizes the callers pick by class (global RULES "Form inputs" class rule), colours from theme tokens so it follows the cms-admin `boardui` theme and the web site themes (D23, WEB-14). The initials rule is today's cms-admin rule (first letters of the first and last word of the name, upper case; the email's first letter when the name is blank), moved into form-commons so both apps use the same one.
- **AP-6 Web account menu after sign-in (web header, `session`).** For a signed-in visitor the web header shows, in place of the "signed in as" line and the Sign out button, the avatar button of AP-5 (36 px round, the same as cms-admin) that opens a dropdown (form-commons dropdown menu, the cms-admin user menu's layout): a label with the display name, the email and the role badge, a separator, and the Sign out item. It has no link to cms-admin (WEB-12) and no profile, password or security item (Q-AP2). Texts come from the sign-in query as today (PS-1 `SignIn`): the button's accessible name is `signedInAs` with the name filled in, the item is `btnLogoutText`, a failed sign-out shows `signOutFailed` as an alert next to the button; when that query failed, the button is named by the built-in last-resort text and the menu still signs out (PS-1 failure rule). The anonymous header (sign-in button and dialog) and the button's place among the header actions (PS-16, Q-HN6) do not change.
  - `GET /api/v1/session` adds the account's `avatar` (`{ url, thumbnailUrl }` or `null`) from `GET /auth/me` (AP-1); the BFF sends no other new field. The BFF passes the avatar only when its `url` and its `thumbnailUrl` both sit on an image origin the web CSP `img-src` allows (exact origin, the list media MU-15 defines); otherwise it sends `null` and the button shows the initials (Q-AP4). The image loads from the media origin under the web Content Security Policy; the avatar adds no CSP source of its own: Cloudinary is allowed already, S3 by `WEB_MEDIA_ORIGIN`, and the local provider of the dev and smoke stacks by their test-stack media origin (MU-15). A CSP violation while the menu shows counts as a failure.
  - Keyboard and screen reader: the dropdown opens with Enter, Space and the down arrow, moves by arrows, closes with Esc and returns focus to the button (Radix dropdown, as in cms-admin).

## Acceptance

Each AP item is checked at its lowest tier by the phase checklists of the feature that builds it. Global success criteria that still hold: 30 (WEB-12, no cms-admin link on web).

## Decisions

The answers to Q-AP1..Q-AP3 below (user 2026-12-08) and Q-AP4 (planner, approved with its draft).

## Out of scope

Uploading an avatar outside the File Library, cropping or editing the image, avatars of other accounts (in the accounts list, presence or audit views), setting the avatar of another account, an audit row for an avatar change, and profile pages on web.

## Open questions

None.

## Answered questions

- **Q-AP1 Where the avatar comes from.** A File Library image, picked or uploaded with the existing picker and stored as a reference; only accounts that can read media (owner, admin, editor) can set one, a guest or reviewer keeps its initials (user 2026-12-08).
- **Q-AP2 Web dropdown items.** Name, email, role badge and Sign out; no link to cms-admin (WEB-12) (user 2026-12-08).
- **Q-AP3 Reviewer sessions.** A reviewer cannot change an avatar; it is refused like every reviewer write (user 2026-12-08).
- **Q-AP4 Where the web avatar image loads from.** From the media origin, as the File Library gives it, under the web CSP image origins of MU-15; the BFF does not serve or copy the image. The dev and smoke stacks (local provider, files served by cms-api on the admin origin over `http:`) name that origin through the test-stack opt-in of MU-15; production providers need no change. The BFF sends `null` for an avatar off those origins, so a misconfigured origin shows the initials, never a blocked image (planner 2026-12-08, checkpoint IAM-C finding IAM-C-qc#1; rejected: a BFF image route, which streams every avatar through web for a problem only the test stacks have).
