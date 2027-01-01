# QC issues handoff

## security-qc
- CIHA-SEC-1 · row CIHA-16 · medium · 413 then client abort logs ERR_HTTP_HEADERS_SENT with a stack trace per request (unauthenticated) · status: closed · next step: add `error` to STREAM_EVENTS with a no-op listener and a `headersSent` guard in HttpExceptionFilter (findings CIH-A-security#1), re-check CIHA-16
- CIHA-SEC-2 · rows CIHA-14, CIHA-17 · high · second file part or wrong-field file leaves an unhandled busboy stream error, process crash (pre-existing, in the file IH-2 changed) · status: closed · next step: error listener before the early return in the `file` handler (findings CIH-A-security#2), re-check CIHA-14, CIHA-17
