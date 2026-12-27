# Board - admin-boardui-redesign

Branch: `feature/admin-boardui-redesign`. Plan: `tasks/plan.md` "Feature admin-boardui-redesign". Built in the main session, no subagents.

## Phase 1: Theme, controls and shell
- [x] ABR-1 (f8f027f5), ABR-2 and ABR-3 (a09058a5), ABR-4 (056ca029), ABR-5 (137d89f2)
- [ ] CBRA: checks run in the session; waiting for the user's look at the screens

## Phase 2: List screens
- [ ] ABR-6 to ABR-9

## Phase 3: Remaining screens
- [ ] ABR-10 to ABR-15

## Notes
- Phase 2: Publish from the list row menu shows no spinner while it runs. Phase 3: hand-made buttons (schema builder rows, media tiles, component collapse) have no pressed colour.
- Phase 2: at 768 px `PageHeader` squeezes the title beside two buttons; stack it below `lg` on the collection list.
- Fixed: edits typed between a document write and the reload of its draft were lost (`ContentForm.e2e.spec.ts:229` after `AdminContentCards`); fields are now locked for that time. Unit test covers it; the two specs in that order are not rerun yet.
- Old dev database and media saved in `.dev-stack/backup-2026-12-26/`.
- Web baseline screenshots for criterion 10 were taken in the session scratchpad; `/cv` byte-equal, `/` differs only in the "Last checked" time.
