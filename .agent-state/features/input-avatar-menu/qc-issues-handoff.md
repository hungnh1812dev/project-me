# QC issues handoff

## qc
- qc-IAM-A-1 · row CIAM-A-4 · CodeMirror core sits in the eagerly preloaded cms-admin vendor chunk (vite manualChunks catch-all) · status: closed · next step: split @codemirror/@lezer out of `vendor`, rebuild, check index.html preloads
- qc-IAM-A-2 · row CIAM-A-5, CIAM-A-13 · form-commons typecheck fails: 2 TS2375 in JsonInput.tsx (exactOptionalPropertyTypes) · status: closed · next step: add `| undefined` to the target prop types, `pnpm typecheck` exit 0
- qc-IAM-A-3 · row CIAM-A-8 · label click does not focus the code editor (contenteditable is not labelable) · status: closed · next step: focus the view on label click, re-check in browser
- qc-IAM-A-4 · row CIAM-A-8 · low: blank editor shows lint error on open; dialog focus not on lazy editor · status: closed · next step: skip lint on blank, focus editor when mounted
- qc-IAM-B-1 · row CIAM-B-12 · medium: an editor never sees Change avatar on the profile page, though PATCH /auth/me allows it · status: closed · next step: gate canChangeAvatar on the `permissions` of GET /auth/me (not GET /roles, which the editor gets 403 on), re-check as editor
- qc-IAM-B-2 · row CIAM-B-18 · medium: console error "use() to suspend in a previous render" from MediaPickerDialog on every owner load of /settings/profile · status: closed · next step: mount the lazy picker without a conditional that changes between renders, console clean on reload
- qc-IAM-B-3 · row CIAM-B-18 · low: after Escape closes the avatar picker, focus falls to the page container, not Change avatar · status: closed · next step: return focus to the Change avatar button on close
- qc-IAM-C-1 · row CIAM-C-5 · high: avatar image blocked by web CSP img-src (media origin differs), initials always show · status: closed · next step: allow the media origin in web img-src or serve it via the BFF; spec WebAccountMenu 'avatar image shows' goes green; re-check CIAM-C-9 on tier 3
