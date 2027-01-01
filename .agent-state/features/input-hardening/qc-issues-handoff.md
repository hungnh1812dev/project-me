# QC issues handoff

## security-qc
- CIHA-SEC-1 · row CIHA-16 · medium · 413 then client abort logs ERR_HTTP_HEADERS_SENT with a stack trace per request (unauthenticated) · status: closed · next step: add `error` to STREAM_EVENTS with a no-op listener and a `headersSent` guard in HttpExceptionFilter (findings CIH-A-security#1), re-check CIHA-16
- CIHA-SEC-2 · rows CIHA-14, CIHA-17 · high · second file part or wrong-field file leaves an unhandled busboy stream error, process crash (pre-existing, in the file IH-2 changed) · status: closed · next step: error listener before the early return in the `file` handler (findings CIH-A-security#2), re-check CIHA-14, CIHA-17

## qc
- CIHB-QC-1 · rows CIHB-4, CIHB-15 · medium · richtext cap 200,000 unreachable on create and update (100 KB body limit gives 413 first); the form shows a generic "something went wrong" on that 413 (findings CIH-B-qc#1) · status: closed (e2e ContentValueCaps, 2027-01-02; number left to the user) · next step: decide the number (raise the document write body limit or lower the richtext cap), map 413 to a size message in the form, then RECHECK CIHB-4 and CIHB-15
- CIHB-QC-2 · row CIHB-13 · low · richtext cap error not linked to the editor with `aria-describedby` (findings CIH-B-qc#2) · status: closed (e2e ContentValueCaps, 2027-01-02) · next step: add `aria-describedby` on the editor, RECHECK CIHB-13
