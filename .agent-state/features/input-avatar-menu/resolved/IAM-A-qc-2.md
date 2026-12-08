# IAM-A-qc#2 form-commons typecheck fails (high, qc)
Problem: `pnpm typecheck` failed with two TS2375 errors in JsonInput.tsx under exactOptionalPropertyTypes.
Impact: the monorepo typecheck gate exited 2, blocking CIAM-A-5 and CIAM-A-13.
Root cause: optional props of JsonCodeEditorProps and TextAreaInputProps (required) did not accept an explicit undefined.
Fix applied: added `| undefined` to those optional props; typecheck passes (uncommitted).
