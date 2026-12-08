# input-avatar-menu handoff

## Decisions in force
- Spec applied 2026-12-08 (draft spec-input-avatar-menu): CodeMirror only on bulk create and the import paste box; height limits JSON 6-24rem, richtext 8-32rem, no drag handle; avatar = File Library image, owner/admin/editor only; web dropdown = name, email, role, Sign out, no cms-admin link; reviewers cannot change an avatar.
- Plan applied 2026-12-08 (draft plan-input-avatar-menu): change type Feature; Q-IAM1 JsonCodeEditor used directly on the import paste box; Q-IAM2 media reference-source registry (identity registers its source, media does not join accounts).
- Replan IAM-7 applied: IAM-6A moved the JWT guard into access core so media no longer imports identity.
- Contract IAM-8: PATCH /auth/me takes the public media uuid or null; the internal file_library.id is resolved and stored server side.
- Design draft design-avatar-image-source applied (user approved).
- User decisions: approved the IAM-7 migration; picker upload (AP-3) stays deferred to features.md Follow-ups; pre-existing red tests are fixed as bug fixes (FX), not committed around; clean-tree rule ignores .agent-state/; user-menu hover dim kept (hover:opacity-80).

## In progress / next
Phase 3 checkpoint IAM-C passed 2026-12-08 (qc tiers 1-3 and security tiers 1 and 3 all pass; full stack and dev stack stopped; findings folder empty).
Uncommitted in the working tree, with no current.md record for the commit gate: qc's e2e edits (WebAccountMenu spec, CspWatch and Session fixtures, Cv* specs, RememberModes, WebSession) and the spec edits under docs/flows/account-profile/ and docs/flows/media/SPEC.md, plus docs/global/reference/env-vars.md. Each still needs the user's yes before a commit.
Next: ask the user how to commit those uncommitted edits (one commit or several, and the message), then run the feature checks: CHECKLIST feature base=e1428cc662274c51eca3862baaa93de337358a03 (qc, then security-qc; tiers 1 and 2 only).
