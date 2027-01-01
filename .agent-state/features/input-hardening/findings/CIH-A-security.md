# Findings - checkpoint CIH-A (security-qc, 2027-01-01)

## CIH-A-security#1 - medium - scope: core-builder - row CIHA-16
Issue: after a 413 sent before the body is read, an abort of the client (RST, early close, or the 5 s / 16 MiB cut of `discardBodyAfterAnswer`) raises an error on the request. `answerTooLarge` removes only `data`, `end`, `close`, `aborted` (`STREAM_EVENTS`); the parser's `error` listener stays, so body-parser calls `next(error)` and `HttpExceptionFilter` tries `res.setHeader` on a response already sent: `ERR_HTTP_HEADERS_SENT`, logged as an ERROR with a stack trace.
Where: apps/cms-api/src/common/middleware/JsonBodyParser.middleware.ts:25 (`STREAM_EVENTS`) and :33-41 (`answerTooLarge`); apps/cms-api/src/common/filters/HttpException.filter.ts:54 (no `res.headersSent` check).
Evidence: live stack, 10 chunked oversize requests to /api/v1/auth/login, each followed by RST: log count of `ERR_HTTP_HEADERS_SENT` 312 to 322 (10 more), 10 x `POST /api/v1/auth/login 413`; 283 in the 6 min of probes. Jest probe on the test app (30 aborted clients): 20 of them (RST and early close) logged the same. No crash, restarts=0.
Attack: an unauthenticated client, before any throttle, floods the error log with stack traces (log volume, alert noise, CPU), one per cheap request.
Fix: add `'error'` to `STREAM_EVENTS` and leave a no-op `req.on('error', () => {})` after the removal in `answerTooLarge`; as a second guard return early in `HttpExceptionFilter.catch` when `res.headersSent`. Add an integration case: oversize chunked body, client reset, expect no error log call.

## CIH-A-security#2 - high - scope: core-builder - rows CIHA-14, CIHA-17
Issue: a multipart upload with a second `file` part, or a file part in a wrong field name, crashes the process. In the `file` handler the extra stream gets `stream.resume()` and `fail()`, and `fail()` calls `parser.destroy()`; busboy then destroys the current file stream with `Error('Unexpected end of file')`. That stream has no `error` listener (the listener added by IH-2 is after the early `return`), so the event is unhandled and Node raises an uncaught exception. Cms-api has no `uncaughtException` handler.
Where: apps/cms-api/src/modules/media/adapters/UploadProcessing.adapter.ts:170-175 (the `stream.resume(); fail(...)` branch; the listener at :176-179 comes after it).
Origin: the branch is from before the phase (same lines at c012015b:164); IH-2 changed this handler and its acceptance asks for no unhandled rejection, so it belongs to this checkpoint.
Evidence: throwaway jest probe (scratchpad) running the real `UploadProcessingAdapter` on a two-file body: jest reports `Unhandled error. (Error: Unexpected end of file` at `parser.destroy()` (adapter line 139), called from line 173. A plain busboy script with the same handler shape ends in `UNCAUGHT Unexpected end of file`. Not run against the live stack, because the crash would stop it (restart policy `no`). The existing unit case `refuses two files with 400` passes because the error event fires after the test ends.
Attack: any account allowed to upload sends one crafted multipart request and stops the API for everyone (web, admin) until a restart.
Fix: attach the error listener before every early return: `stream.on('error', () => undefined)` at the top of the `file` handler (or `stream.resume()` plus the listener), and add a unit case that fails on an unhandled error (for example `process.once('uncaughtException')` asserted after a tick) for two files and a wrong field.

## Seen, not findings
- Low, informational, before the phase: undecodable percent path via Traefik answers plain `400 Bad Request` from the proxy (row CIHA-19); the app's own answer for the same path echoes the bad segment in `message` (`Failed to decode param '%E0%A4%A'`, the framework's text).
- Low, before the phase: `UploadProcessing.adapter.ts:140` `void dispose().finally(...)` would be an unhandled rejection if `rm` itself failed (not reproduced; `force: true`).
