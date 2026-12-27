# Board - admin-boardui-redesign

Branch: `feature/admin-boardui-redesign`. Plan: `tasks/plan.md` "Feature admin-boardui-redesign". Built in the main session, no subagents.

## Phase 1: Theme, controls and shell
- [x] ABR-1 (f8f027f5), ABR-2 and ABR-3 (a09058a5), ABR-4 (056ca029), ABR-5 (137d89f2)
- [ ] CBRA: checks run in the session; waiting for the user's look at the screens

## Phase 2: List screens
- [x] ABR-6, ABR-7, ABR-8, ABR-9
- [ ] CBRB: checks run in the session; waiting for the user's look at the screens

## Phase 3: Remaining screens
- [x] ABR-10 to ABR-14
- [x] ABR-15: every e2e spec on the production images (the selector leaves out AdminCsp and AdminTheme, so they were added by hand); the specs that reset rate limits (route off in production) and the schema save specs ran on the dev stack
- [ ] CBRC: waiting for the user's look at the screens

## Notes
- Open: `docs/screenshots/*.png` (README) still show the old look; retake them once the user accepts the screens.
- Open: a hard load of the schema builder logs React's conditional `use()` error on the dev server (`config/locales/index.ts`, older than this branch).
- ABR-12: the picker attaches a file on the first click, so there is no selected state to mark.
- Fixed: edits typed between a document write and the reload of its draft were lost (`ContentForm.e2e.spec.ts:229` after `AdminContentCards`); fields are now locked for that time. Unit test covers it; the two specs pass in that order (dev stack).
- Open: `scripts/e2e-snapshot.sh` restore sometimes fails on the smoke stack ("database is being accessed by other users"): cms-api reconnects between the disconnect and the drop.
- Old dev database and media saved in `.dev-stack/backup-2026-12-26/`.
- Web baseline screenshots for criterion 10 were taken in the session scratchpad; `/cv` byte-equal, `/` differs only in the "Last checked" time.
