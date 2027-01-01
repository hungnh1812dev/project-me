---
flow: media
replaces: §15, §15.1, §15.2, §15.3, §15.4, MU-1..MU-5, §14 Q-MU1..Q-MU6, D12
summary: Media library: upload with progress, replace in place, alt text, delete while unreferenced, purge; stored file names; Cloudinary names and folder, audio files, allowed kinds per media field, kind icons; S3-compatible storage (AWS S3, Cloudflare R2)
---

# Media: spec

Part of the [project spec](../../../SPEC.md). Flow `media`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

Editors upload files to the File Library (`/media`) and from a media field, replace a file in place, edit alt text, and delete files no document references; a job purges cloud objects afterwards. Uploads are checked by magic bytes, images are re-encoded, and the stored name carries the first 8 hex of the file hash. The full decision is D12 in Decisions below.

Endpoints: [api-contract.md](../../global/reference/api-contract.md) row "Media". Values (upload limits, upload request timeout): [canonical-values.md](../../global/reference/canonical-values.md).

### Upload fixes (2026-11-03, user report)

Scope: the cms-admin upload dialog, the File Card (`MediaGrid` card) and `MediaInput` (form-commons), the stored file name in cms-api media (new uploads and a rename migration for existing rows), and the proxy and server timeouts the upload path crosses. The media API keeps its routes and response shape; only the value of `fileName` changes (MU-3). Storage keys stay UUIDv7 (D12), so stored object names and URLs do not change.

### Findings (from the code, 2026-11-03)

| # | Report | Cause |
|---|---|---|
| F1 | Progress bar jumps to 100 % on Safari (macOS), then the user still waits | The bar measures only bytes handed to the browser. Safari reports upload progress coarsely (often one event at the end), and after the last byte the server still spools, re-encodes (sharp) and uploads to Cloudinary inside the same request. The `processing` state exists in `UploadQueue.rules.ts`, but the dialog draws it as a full determinate bar and the batch bar counts it as complete. |
| F2 | Uploads often fail with "Could not reach the server..." (`canceled` in the network tab) | Every cms-admin request, uploads included, uses the 10 s client timeout (`API_TIMEOUT_MS`, `lib/Api.client.ts`). An upload whose sending plus server processing passes 10 s is aborted by axios (the browser shows `canceled`), and `toMediaError` maps every response-less failure, timeouts and user cancels included, to the network message. Behind it: Traefik v3 stops reading a request body after 60 s by default (`respondingTimeouts.readTimeout`), and Node's HTTP server ends a request after 300 s (`requestTimeout`). |
| F3 | File name format | The stored `fileName` is the sanitized original name; `MediaDetails` shows `<fileName> · <hash8>`. |
| F4 | Extension hidden on long names | The name is one `truncate` line, so its end (the extension) is cut first. |
| F5 | `MediaInput` footer has no frame | Preview and details sit loose in the field; the File Card has a bordered frame, `MediaInput` does not. |

### Storage provider and file kinds (2026-12-05, user request)

Scope: the Cloudinary storage provider of cms-api media (`MediaStorage`, `Cloudinary.adapter.ts`), the allowlist and limits (audio added), a new `allowedKinds` key on `media` fields (schema format, schema builder popup, document writes, the media field's picker and upload), and the kind icons of the File Card (`MediaGrid` card) and `MediaInput` (`MediaPreview`, form-commons). Storage keys stay UUIDv7 (D12). The local and fake providers keep their behaviour. The public site does not render audio (Out of scope).

### Findings (from the code, 2026-12-05)

| # | Report | Cause |
|---|---|---|
| P1 | Cloudinary does not show the file name the File Card shows | `cloudinaryUploadOptions` sends only `public_id` (the UUIDv7 key), no `display_name`, so the Cloudinary console names the asset by its key. |
| P2 | Uploads land in the Cloudinary root folder | The account uses Cloudinary dynamic folders: an asset is placed only by the `asset_folder` upload parameter; a `/` in `public_id` is part of the id, not a folder. The adapter sends no `asset_folder`. |
| P3 | The public id carries the folder path | `publicIdOf` prefixes the key with `CLOUDINARY_FOLDER` (`<folder>/<key>`), the fixed-folder way of placing an asset. |
| P4 | Audio files are refused | The D12 allowlist and `MediaKind` (`image`, `pdf`, `video`) have no audio type; `415 MEDIA_UNSUPPORTED_TYPE`. |
| P5 | No way to limit which files a media field takes | A `media` field has no key for it; its picker lists and its upload accepts every allowlisted type. |
| P6 | Files without a thumbnail are hard to tell apart | `MediaPreview` draws a kind icon for image, video and PDF and a generic file icon otherwise; only video gets a kind badge; there is no audio icon. |

### S3-compatible storage (2026-12-06, user request)

Scope: a new storage provider `s3` in cms-api media for AWS S3 and Cloudflare R2 (one adapter on the S3 API), its env keys and the `media_provider` value it records, how its files are served, and the image origin the web and cms-admin CSPs and image allow-lists accept. The upload pipeline (D12 checks, re-encoding, `storedFileNameOf`), the media API routes and response shape, and the local, fake and Cloudinary providers keep their behaviour. Storage keys stay UUIDv7 (D12).

### Findings (from the code, 2026-12-06)

| # | Finding | Effect |
|---|---|---|
| S1 | `MEDIA_PROVIDERS` is `fake`, `cloudinary`, `local`; the `media_provider` database enum is `cloudinary`, `preset`, `local` | No S3 path; a row stored on S3 has no provider value to record |
| S2 | The `MediaStorage` port returns `url`, `thumbnailUrl` and `deliveryOrigin`; a bucket has no image transforms and no public URL of its own (R2 serves public reads only through a custom domain or its `r2.dev` host; its presigned URLs work only on the S3 API host, ADR 0013) | The serving model and thumbnails must be decided |
| S3 | A replace stores the new bytes under a new UUIDv7 key; tombstoned objects are removed by the purge job through `delete(key, kind)`, which carries no MIME type | The object key must follow from the storage key alone |
| S4 | The web CSP `img-src`, the web richtext image allow-list, the web site-header icon check and the cms-admin nginx CSP name only `https://res.cloudinary.com` | Images on any other origin are blocked on both sites |
| S5 | cms-api already depends on `@aws-sdk/client-s3` (backups, read-only, path-style) and its integration tests have an S3 stand-in (SeaweedFS Testcontainer) | No new dependency is needed; the adapter can be tested against a real S3 API |
| S6 | `DocumentMediaService.richtextImageOrigins` returns only the active storage's origin | After a switch from Cloudinary, a document whose richtext holds an older Cloudinary image can no longer be saved |

## Requirements

**MU-1 Honest progress (F1).** Owner: cms-admin `features/media` (`UploadQueue.rules.ts`, `useUploadQueue.ts`, `UploadDialog.tsx`).
- A file row shows a determinate bar with `Uploading <n> %` only while bytes are being sent and the browser reports a known total. When the total is unknown, or once every byte is sent, the row shows an indeterminate bar (native `<progress>` without `value`) with the existing `Processing...` label until the server answers.
- No bar, per file or batch, shows 100 % before the server has answered for every file it covers.
- Batch bar: each accepted file is weighed by its size. While sending, its sent bytes count for `UPLOAD_SENT_SHARE` = `0.9` of the file (named constant in `UploadQueue.rules.ts`); a `processing` file counts 90 %; a `done` or `failed` file counts 100 % (settled; a failed one is still listed as failed). Processing fills the last 10 % only when the server answers. The bar never moves backwards.
- Screen readers: the indeterminate bar keeps its accessible name; the row's status text changes from the percentage to `Processing...`.

**MU-2 Uploads are not cut off by a timeout (F2), and slow requests are bounded (SQ-1).** Owners: cms-admin `features/media` (`Media.api.ts`, `Media.constants.ts`, `Media.errors.ts`), `features/auth` (`Auth.interceptor.ts`, fresh token before an upload) and `lib/ApiFailure.errors.ts`; cms-api `Bootstrap.setup.ts` (where the app listens; `main.ts` only calls `bootstrap()`); `docker-compose.smoke.yml`; `docs/deployments/traefik.md`. Amended 2026-11-03 (user, Q-UT3 option 2, ADR 0014): N = 5 min.
- `upload` and `replaceFile` pass `timeout: MEDIA_UPLOAD_TIMEOUT_MS` = 4 min (constant in `Media.constants.ts`, below the proxy's N so the browser reports "took too long" before the proxy cuts) instead of the 10 s default; every other call keeps `API_TIMEOUT_MS`.
- `ApiFailure.errors.ts` gains two additive exports, `isRequestTimeout(error)` and `isRequestCanceled(error)`; the `ApiFailure` union is unchanged, so no other caller changes. `toMediaError` checks them first: a timeout shows the new copy `COPY.media.errors.timeout` ("The upload took too long. Try again, or try a smaller file."); a cancel the user started (remove, stop, close) shows no error (the row is already gone). The network message stays for real connection failures.
- **Fresh token before an upload (S).** cms-api checks the access token when the request headers arrive, and an early 401 to a half-sent upload can reach the browser as a network error (the proxy closes the connection). So `upload` and `replaceFile` opt in, per request, to a check in the auth interceptor: when the in-memory access token's JWT `exp` is less than `ACCESS_TOKEN_REFRESH_MARGIN_MS` (60 s) away, or `exp` cannot be read, the interceptor runs the existing single-flight, cross-tab refresh first and sends the new token. A refused refresh ends the session as the 401 path does, and the upload is not sent. Other calls are unchanged (refresh on 401 and retry once).
- **Proxy (smoke and the deploy repo).** The Traefik entrypoint `readTimeout` is N = 5 min for every route (it also bounds slow request headers). A separate router `api-upload` matches only `POST /api/v1/media` and `PUT /api/v1/media/:id/file`, in every path form cms-api accepts (case-insensitive, optional trailing slash; MUF-8-security#1) (explicit priority above `api`, same service) with the middlewares `api-inflight` (`inFlightReq`, 100 per client IP) and `upload-close` (`headers.customResponseHeaders`, `Connection: close`). The `api` router keeps `api-inflight` too, because the 5 min entrypoint value applies to every `/api` route, login and the other anonymous routes included (each router counts its own 100). `Connection: close` makes Traefik skip draining up to 256 KB of an unread body before it answers, so an early 401/403 to a slow anonymous upload ends at once; keep-alive stays on for every other route. Traefik stays `v3.6` (no router-level timeouts). The first task confirms on smoke that the header reaches the client on v3.6 and that slow headers are bounded by the entrypoint value.
- cms-api sets the Node server `requestTimeout` = N (5 min) from a named constant in `Bootstrap.setup.ts` (no new env key; `headersTimeout` stays at the Node default) and keeps the error-filter change that closes the socket after a 401/403 to an unfinished multipart request (defence in depth when Node is reached directly). `docs/deployments/traefik.md` states the values, the `api-upload` route and its two `Middleware` objects for the deploy repo, and the real cause of the slow-body hold.
- Accepted limits: an upload slower than 4 min fails with the timeout copy (100 MB needs about 3.5 Mbit/s); slow requests on any route are held at most 5 min (was 60 s by Traefik's default before this section); every upload response closes its connection; HTTP/2 and TLS behaviour cannot be shown on smoke (plain HTTP/1.1).
- Rate limits, size limits (§6) and the D12 checks are unchanged.

**MU-3 Stored file name `<stem>_<hash8>.<ext>` (F3).** Owner: cms-api `modules/media` (high-risk path, security gate). The rule `storedFileNameOf(originalName, sha256, mimeType)` lives in `domain/MediaUpload.rules.ts` and is applied once, in the step that produces the prepared upload (where the hash of the stored bytes is known), so `POST /media` and `PUT /media/:id/file` both store it without their own copy of the rule.
- `<stem>`: the sanitized original name (existing `sanitizeFileName`) without its extension. `<hash8>`: the first 8 hex characters of the `sha256` of the stored bytes (after re-encoding). `<ext>`: the original extension, lower-cased, when it belongs to the detected type; otherwise the detected type's canonical extension (`jpeg` -> `jpg`, `png`, `webp`, `gif`, `avif`, `pdf`, `mp4`). A name with no extension gets the canonical one.
- Examples: `Photo.JPG` -> `Photo_a1b2c3d4.jpg`; `scan` (a pdf) -> `scan_9f8e7d6c.pdf`; `fake.png` holding JPEG bytes -> `fake_a1b2c3d4.jpg`.
- Uploading a file whose stem already ends with `_<hash8>` of the same bytes keeps the name (no `x_a1b2c3d4_a1b2c3d4.jpg`).
- The stem is cut so the whole name stays within `FILE_NAME_MAX_LENGTH` (255 characters); the suffix `_<hash8>.<ext>` is never cut.
- A replace stores the new file's name with the new hash. The tombstone row keeps the previous name (unchanged behaviour).
- Search by name keeps working on the original stem (`search` matches `file_name`).
- **Existing rows (Q-MU6):** one Prisma migration (`apps/cms-api/prisma/migrations/<timestamp>_media_stored_file_name/migration.sql`, plain SQL, no app code) renames every `file_library` row, live and tombstoned, to the same rule: `<stem>_<left(sha256, 8)>.<ext>`, using the row's `mime_type` for the extension check and the canonical extension, and cutting the stem so the name fits 255 characters. A row that already ends with `_<left(sha256, 8)>.<ext>` is left as is, so running the SQL twice changes nothing. It runs with the other migrations through `db:migrate` / `deploy:migrate`; no new CLI and no new env key. It changes only `file_name` (no key, URL, hash or timestamp). Document references read the name from the row, so they show the new name without a rewrite.
- The SQL and `storedFileNameOf` must give the same name for the same row; an integration test checks this on a shared fixture set (acceptance 4a).

**MU-4 The extension stays visible (F4, Q-MU3).** Owner: form-commons `media-input/` (new exported component `FileName`; an additive public API change, `PublicApi.snapshot.ts` updated).
- `FileName` splits a name into a shrinking head and a fixed tail: the tail is `_<hash8>.<ext>` when the name ends that way, else `.<ext>`, else empty. The head truncates with an ellipsis; the tail never shrinks: `a-very-long-holiday-ph..._a1b2c3d4.jpg`. The full name stays in `title` and in the accessible text (no ellipsis read out).
- `MediaDetails` shows the stored `fileName` through `FileName` and drops the ` · <hash8>` addition (the hash is now in the name). The `sha256` prop stays accepted (public API unchanged).
- The cms-admin upload dialog file rows show the local file name through `FileName` while the file waits or is sent, and the stored name from the server's answer once it is done.
- Works at the narrowest File Card width, in `MediaInput` at the editor's narrowest column, and in the upload dialog rows.

**MU-5 `MediaInput` frame (F5).** Owner: form-commons `media-input/MediaInput.tsx`.
- With a file attached, the preview and the details footer (with the Delete button) sit inside one frame with the File Card's look: `rounded-md border border-border bg-card p-3`, theme tokens only. The empty drop area keeps its dashed border. When the field has an error, the frame border uses the field's error token, like other inputs.

**MU-6 Cloudinary shows the stored name (P1, Q-MP4).** Owner: cms-api `modules/media` (high-risk path, security gate). Every Cloudinary upload, `POST /media` and `PUT /media/:id/file`, sends `display_name` = the stored `fileName` (MU-3), the name the File Card shows. The use case hands the stored name to the storage port with the bytes (an additive field of the put input); the local and fake providers ignore it (their stored names stay UUIDv7). An alt text edit does not change it. The public id is not named after the file (MU-8).

**MU-7 Cloudinary folder (P2).** Owner: cms-api `modules/media`. When `CLOUDINARY_FOLDER` is set, every Cloudinary upload sends `asset_folder` = its value, so the asset shows in that folder; unset, the asset stays in the root folder. The legacy `folder` parameter is not sent (it would put the path back into the public id). No new env key; `CLOUDINARY_FOLDER` keeps its name and gains this meaning ([env-vars.md](../../global/reference/env-vars.md)).

**MU-8 Public id is the storage key (P3).** Owner: cms-api `modules/media`. The Cloudinary public id is the UUIDv7 storage key alone (a PDF, uploaded as a raw resource, keeps `<key>.pdf`), with no folder path, for upload, delete and the purge job. The `url` and `thumbnailUrl` of new uploads therefore have no folder segment; stored rows keep their `url`. Files uploaded before this change (public id `<folder>/<key>`, in the root folder) are not moved, renamed or re-uploaded, and delete and purge have no fallback for them: their old test assets are removed by hand in the Cloudinary console (Q-MP3).

**MU-9 Audio files (P4, Q-MP2).** Owners: cms-api `modules/media` (`domain/Media.constants.ts`, `domain/MediaUpload.rules.ts`, the Cloudinary adapter; high-risk path, security gate), cms-admin `features/media` (`Media.constants.ts`, copy), the shared constants contract.
- `MediaKind` gains `audio`. The allowlist (D12) gains, by detected MIME type: `audio/mpeg` (`mp3`), `audio/mp4` and `audio/x-m4a` (`m4a`), `audio/wav` (`wav`), `audio/ogg` (`ogg`). The first extension is the canonical one of MU-3. Detection stays magic bytes only; a detected type outside the list, an Opus-only result included, stays `415 MEDIA_UNSUPPORTED_TYPE`.
- Audio is stored as uploaded (no re-encoding, like video and PDF); its size limit is in [canonical-values.md](../../global/reference/canonical-values.md) "Upload limits". The request cap stays the largest kind limit plus framing (unchanged while audio is not the largest).
- Cloudinary stores audio as resource type `video` (Cloudinary's type for audio); no thumbnail (`thumbnailUrl` null).
- Replace in place keeps the kind: audio replaces only audio (the family message names audio too).
- The library filter offers "Audio" (`audio/*`); the unsupported-type and family-mismatch messages list the audio types.
- cms-admin mirrors the new types and limit in `Media.constants.ts`; the shared constants contract (`mediaUpload.allowedMimeTypes`, `maxBytesByKind`) fails when the two sides differ.
- The MU-3 rename migration is not changed (no audio row existed before it).

**MU-10 Allowed file kinds per media field (P5, Q-MP1, Q-MP6).** Owners: cms-api `modules/content-engine` (schema format), `modules/content-types` (`GET /content-types` reports the key), `modules/media` (`DocumentMediaService`, the write check; high-risk path, security gate), `GET /media` (list filter); cms-admin `features/content-types` and `views/schema-builder` (the popup control), `features/media` (picker and upload of the field).
- A `media` field takes an optional key `allowedKinds`: a non-empty list of distinct media kinds (`image`, `video`, `audio`, `pdf`). Absent means every kind (the default). On any other type it is `schema.invalid` (error path `fields[i].allowedKinds`); an empty list, a repeat or an unknown kind is `schema.invalid` too. Metadata only: no column, no migration; a schema save that only changes it is not destructive. `GET /content-types` reports it only when set. The key is documented in [content-schema.md](../../modules/content-schema.md) "Fields".
- Schema builder (SB-8 popup): on a `media` field, an "Allowed file types" group of checkboxes, one per kind (Images, Videos, Audio, PDF), all checked by default; all checked writes no key; unchecking the last one is not possible (the live check reports it, SB-9). A change of type away from `media` drops `allowedKinds`.
- cms-api: a document write (create, update, bulk) that points a `media` field, at any depth of components, at a file whose kind the field does not allow is refused with the existing `DOCUMENT_INVALID` answer and a message naming the field path and the allowed kinds; it never says which kind the file has. The check runs on every write of the field, so after the owner narrows the list a document that still holds a file of a removed kind cannot be saved until the editor replaces or clears that file (Q-MP6). Richtext images are unchanged (images only).
- `GET /media` gains an optional, repeatable `kind` query parameter (one of the media kinds; an unknown value is `400`); with several values it lists files of any of them; with `mimeType` both must match. An additive change: callers without `kind` are unchanged.
- cms-admin media field: the picker lists only the allowed kinds (its type filter offers only them); its upload dialog accepts only the allowed kinds (the file input's `accept` and the queue's file check, with a message naming the allowed kinds). The File Library page (`/media`) keeps every kind.

**MU-11 Kind icons for files without a thumbnail (P6, Q-MP5).** Owner: form-commons `media-input/MediaPreview.tsx` (used by the File Card and `MediaInput`).
- A file with no picture to show draws the icon of its kind from one kind table: image `Image`, video `Video`, audio `Music`, PDF `FileText`, anything else `File` (`lucide-react`, already a dependency). Adding a kind is one row of that table.
- The kind badge shown today on video is drawn for audio and PDF too, from the same table (labels from the caller's copy: "Video", "Audio", "PDF"); images and unknown kinds get no badge. The badge's look is unchanged (theme tokens only).
- The `MediaPreview` props stay compatible: the labels gain optional entries; a caller that passes none keeps today's output for image and video.

**MU-12 S3-compatible provider (S1, S3, S5; Q-S3-1, Q-S3-2, Q-S3-4, Q-S3-6, Q-S3-7).** Owners: cms-api `modules/media` (high-risk path, security gate), cms-api config (env schema), one Prisma migration.
- `MEDIA_PROVIDER` gains `s3`: one adapter for every S3 API store. AWS S3 when `MEDIA_S3_ENDPOINT` is unset (virtual-hosted addressing); Cloudflare R2, or another S3 API store, when it is set to the store's S3 API origin (R2: `https://<account-id>.r2.cloudflarestorage.com`, region `auto`; path-style addressing).
- Env keys ([env-vars.md](../../global/reference/env-vars.md)): `MEDIA_S3_BUCKET`, `MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY` and `MEDIA_S3_PUBLIC_URL` are required with `MEDIA_PROVIDER=s3`; `MEDIA_S3_REGION`, `MEDIA_S3_ENDPOINT` and `MEDIA_S3_PREFIX` are optional. cms-api refuses to start, naming the key, when a required key is missing or a value is malformed; the secrets never appear in logs or in the config summary. No startup call to the bucket.
- The adapter uses `@aws-sdk/client-s3` (no new dependency) and stores each file with one `PutObject` carrying its known length (every kind limit is far below the single-request maximum); no multipart upload.
- Every row it stores records provider `s3`: the `media_provider` enum gains `s3` in one additive Prisma migration; existing rows are unchanged.
- Object key: `<MEDIA_S3_PREFIX>/<storage key>` when the prefix is set, else the storage key alone; no extension and no file name in it (the port is unchanged). `MEDIA_S3_PREFIX` is one or more path segments of `[a-z0-9-]`, no leading or trailing `/`.
- Object metadata: `Content-Type` = the detected MIME type (never the client's), `Cache-Control` = [canonical-values.md](../../global/reference/canonical-values.md) "Media object cache", `Content-Disposition` = `inline` with the stored `fileName` (MU-3) as `filename` (ASCII fallback) and `filename*` (UTF-8). No ACL is sent: public read is a bucket setting, documented in `docs/deployments/`.
- Adding another provider stays one adapter, one `MEDIA_STORAGE_FACTORIES` entry and one config enum value (module doc "Where to change what").

**MU-13 Serving S3 files by public URL (S2; Q-S3-3, Q-S3-8).** Owner: cms-api `modules/media`.
- `url` = `MEDIA_S3_PUBLIC_URL` + `/` + the object key. `MEDIA_S3_PUBLIC_URL` is an absolute `https:` URL (`http:` only outside production) with no credentials, query, fragment or trailing slash: on R2 a custom domain bound to the bucket (or its `r2.dev` host outside production), on AWS a CloudFront distribution or the bucket's public host. `deliveryOrigin` is its origin.
- `thumbnailUrl` = `url` for images (they are already re-encoded), `null` for every other kind. No signed URLs and no cms-api proxy route.
- Objects never change after the put (a replace uses a new key, S3), so the long cache of MU-12 is safe.

**MU-14 Replace, delete and purge on S3 (S3; Q-S3-5).** Owner: cms-api `modules/media` (high-risk path, security gate).
- Same lifecycle as the other providers: a replace stores the new object under a new key and the old one is removed by the purge job after the grace period; a failed row insert deletes the new object at once; the purge deletes the object with `DeleteObject` on its object key.
- Deleting a missing object is not an error; any other failed delete leaves the tombstone for the next purge run and is logged without credentials.
- The purge job removes only objects of the active provider and skips rows of other providers (unchanged). Bucket versioning is not relied on: with versioning on, a purged object keeps its old versions until the bucket's lifecycle rule removes them (documented in `docs/deployments/`).

**MU-15 The media origin on the sites (S4, S6; Q-S3-9, Q-S3-10).** Owners: web (CSP `img-src`, the richtext image allow-list, `features/site-header` icon check), cms-admin nginx CSP, cms-api `modules/media` (`DocumentMediaService`).
- web: an optional runtime key `WEB_MEDIA_ORIGIN` (one `https:` origin, nothing else; a malformed value stops the server at start) is added to `img-src` and to the image origins the richtext sanitizer and the site-header icon accept, beside `https://res.cloudinary.com`. Unset: the web is unchanged.
  - Test stacks (account-profile Q-AP4): `WEB_MEDIA_ORIGIN` may be one `http:` origin only with the opt-in `ALLOW_HTTP_MEDIA_ORIGIN=smoke` (unset, blank or `smoke`; any other value, or an `http:` origin without it, stops the server at start). The dev and smoke stacks run the local provider, whose files cms-api serves on the admin origin (`MEDIA_LOCAL_PUBLIC_URL`), so both set `WEB_MEDIA_ORIGIN` to that origin with the opt-in. Deploy config never sets the opt-in. The site-header icon keeps its `https:`-only check (public-site PS-1), so the stacks still show the static icon.
- cms-admin: an optional runtime key `CSP_MEDIA_IMG_SRC` (one `https:` origin, checked at container start like `CSP_EXTRA_IMG_SRC`) is added to `img-src`. Unset: unchanged.
- cms-api: a richtext image is accepted on the active storage's delivery origin and, while any live row of provider `cloudinary` exists, on the Cloudinary delivery origin, so a switch from Cloudinary to S3 keeps older documents savable.
- A provider switch copies nothing: existing rows keep their provider and URL; their objects are purged only while their provider is the active one (unchanged), otherwise removed by hand.

## Acceptance

1. Unit (cms-admin): progress events `0 -> total` move the item `uploading -> processing`; the batch percent stays at or below 90 % of the file until `markDone`, then reaches 100 %; with an unknown total the row renders `<progress>` without `value`; the batch percent never decreases across a sequence of events.
2. Unit (cms-admin): `upload` and `replaceFile` send `timeout = MEDIA_UPLOAD_TIMEOUT_MS` (4 min), other media calls keep the default; an axios timeout maps to the timeout copy, a cancel to no visible error, a response-less failure to the network copy.
2a. Unit (cms-admin): a request that opts in to the fresh-token check, with an access token whose `exp` is under 60 s away or unreadable, is sent only after one shared refresh and carries the new token; a token with more time left is sent as is without a refresh; a refused refresh ends the session and the request is not sent; requests that do not opt in behave as before; `upload` and `replaceFile` opt in, other media calls do not.
3. Unit (cms-api): `storedFileNameOf` gives the examples of MU-3, keeps an already-suffixed name, uses the canonical extension on a mismatch, and cuts a 300-character stem so the name is 255 characters with the suffix whole.
4. Integration (cms-api): `POST /media` and `PUT /media/:id/file` answer and store `fileName` = `<stem>_<first 8 of sha256>.<ext>`; `GET /media?search=<original stem>` finds the file.
4a. Integration (cms-api, Testcontainers): rows seeded with old names (with and without extension, upper-case extension, mismatched extension, a 255-character name, a tombstone, one already in the new format) are renamed by the migration SQL exactly as `storedFileNameOf` names them; running the SQL a second time changes no row; `storage_key`, `url`, `sha256` and `updated_at` are unchanged.
5. Unit (form-commons): `FileName` keeps `_a1b2c3d4.jpg`, `.pdf` or nothing as the fixed tail, `title` holds the full name; `MediaDetails` renders the stored name without ` · `; `MediaInput` with a value renders one bordered frame containing the preview and `media-details`; the empty state is unchanged.
6. Tier 3: through the smoke proxy, an upload whose request lasts longer than 60 s and less than 4 min (a throttled upload of a large allowed file) succeeds.
6b. Tier 3 (smoke proxy, Traefik v3.6): an anonymous 200 KB multipart `POST /api/v1/media` sent at 2 KB/s gets its 401 within 5 s with `Connection: close` and the connection closes; an anonymous `PUT /api/v1/media/<id>/file` also answers with `Connection: close`; other `/api` answers carry no `Connection: close` and keep the connection; a request whose headers arrive slowly, to `/api/v1/media` or any other route, is closed by the proxy after about 5 min, not 15.
6a. Tier 3: on the smoke stack, `deploy:migrate` applies the new migration on a database that already holds media rows with old names (seeded before the migration), the API then lists them in the new format, and a second `deploy:migrate` run reports nothing to apply.
7. Tier 2 browser (Chromium): the upload dialog shows the indeterminate bar after sending and no 100 % before the row is done; dialog rows, File Card and `MediaInput` show long names with the extension visible; the `MediaInput` frame is visible.
8. Manual (user, Safari on macOS; no WebKit e2e project, Q-MU4): the bar no longer sits at 100 % while waiting; a 50 MB video upload completes.
9. Unit (cms-api, stubbed Cloudinary client): an upload sends `public_id` = the key (`<key>.pdf` for a PDF), `display_name` = the stored `fileName`, `asset_folder` = `CLOUDINARY_FOLDER` when set and no `asset_folder` when unset, never `folder`; delete and purge destroy the same public id; audio uses resource type `video` and gets no thumbnail.
10. Unit (cms-api): each audio type of MU-9, from real sample bytes, is detected as its MIME type, kind `audio`, and named with its canonical extension; an audio file over its limit is refused with `MEDIA_FILE_TOO_LARGE`; audio replaced by an image is the family mismatch; SVG and HTML are still refused.
11. Unit (cms-api): the schema check accepts `allowedKinds` on `media` only, refuses an empty list, a repeat, an unknown kind and the key on another type; `GET /content-types` reports it only when set.
12. Integration (cms-api): a document write pointing a `media` field (root and inside a repeatable component) with `allowedKinds: ["image"]` at a PDF is `DOCUMENT_INVALID` with the field path and no file kind in the message; the same write with an image passes; a field without the key takes any kind; `GET /media?kind=image&kind=audio` lists only those kinds, an unknown `kind` is `400`.
13. Unit (cms-admin and form-commons): the shared constants contract holds the audio types and limit; `MediaPreview` draws `Music` and the "Audio" badge for an audio file, `FileText` and the "PDF" badge for a PDF, `File` and no badge for an unknown type; the schema builder popup shows the "Allowed file types" group only on `media`, writes no key when all are checked, and drops the key on a change of type; the media field's picker sends `kind` for its allowed kinds and its upload refuses another kind with the message.
14. Tier 2 browser (Chromium, dev stack, local provider): an MP3 uploads in the File Library and its card shows the audio icon and badge; a PDF card shows its icon and badge; a media field limited to images shows only images in its picker and refuses a PDF in its upload dialog; saving a document whose field holds a now-disallowed file shows the field error.
15. Manual (user, real Cloudinary account, dynamic folders): after an upload and a replace, the console shows the asset in `CLOUDINARY_FOLDER` with display name `<stem>_<hash8>.<ext>` and a public id without a folder path; a delete followed by the purge removes it.
16. Unit (cms-api, stubbed S3 client): a put sends the bucket, the object key (with and without `MEDIA_S3_PREFIX`), the detected `Content-Type`, the length, the `Cache-Control` value and a `Content-Disposition` holding the stored name (a non-ASCII name in `filename*`), and no ACL; `url` = public URL + `/` + object key; `thumbnailUrl` = `url` for an image and `null` for video, audio and PDF; delete sends `DeleteObject` on the same key; a missing object is no error; path-style addressing exactly when `MEDIA_S3_ENDPOINT` is set.
17. Unit (cms-api config): `MEDIA_PROVIDER=s3` without each required key fails startup naming that key; a malformed `MEDIA_S3_PUBLIC_URL`, `MEDIA_S3_ENDPOINT` or `MEDIA_S3_PREFIX` is refused; an `http:` public URL is refused in production; the two secrets are masked in the config summary; `.env.example` lists every new key (env example contract).
18. Integration (cms-api, Testcontainers S3 stand-in): `POST /media` stores the object with its `Content-Type` and `Cache-Control` and a row of provider `s3`; `PUT /media/:id/file` stores a new object and keeps the old one until the purge; after the grace period the purge removes the old object and the deleted file's object and keeps the live one; the migration adds `s3` to `media_provider` and changes no existing row.
19. Unit (cms-api): with provider `s3`, richtext images on the Cloudinary origin are accepted while a live `cloudinary` row exists and refused when none does; images on the S3 origin are accepted.
20. Unit (web, cms-admin): with `WEB_MEDIA_ORIGIN` set, the CSP `img-src` holds it and the richtext sanitizer and the site-header icon accept an image on it and still refuse any other origin; unset, both are unchanged; a malformed value stops the start; an `http:` origin is accepted only with `ALLOW_HTTP_MEDIA_ORIGIN=smoke` and stops the start without it, and an opt-in value other than `smoke` stops the start; the cms-admin header script adds `CSP_MEDIA_IMG_SRC` to `img-src` and refuses a malformed value.
21. Tier 3 (smoke stack, local provider, the S3 keys unset, `WEB_MEDIA_ORIGIN` the admin origin with the test-stack opt-in): cms-api, web and cms-admin start with the changed env schema and CSP scripts, an upload is served and shown as before (on web too, with no CSP violation), and `deploy:migrate` applies the enum migration.
22. Manual (user, a real Cloudflare R2 bucket with a custom domain, and a real AWS S3 bucket): with `MEDIA_PROVIDER=s3`, an upload, a replace, a delete and the purge leave the bucket as MU-14 says; the image shows in cms-admin and, with `WEB_MEDIA_ORIGIN` set, on the public site; a download keeps the stored name.

Global success criterion of this flow ([ACCEPTANCE.md](../../global/ACCEPTANCE.md)): 13.

## Decisions

**D12 Media.** Type detected from magic bytes against an allowlist (`jpeg png webp gif avif pdf mp4`, and since 2026-12-05 `mp3 m4a wav ogg`, MU-9); SVG and HTML always rejected. Images re-encoded with sharp (strips EXIF/GPS); other kinds stored as uploaded. Storage keys UUIDv7; full SHA-256 stored (no upload is deduplicated by it). Soft delete, blocked (`409 MEDIA_IN_USE`) while any document references the file; a job purges cloud objects afterwards. The stored `fileName` is `<stem>_<hash8>.<ext>` (§15 MU-3); existing rows are renamed by one SQL migration; storage keys stay UUIDv7. Amended 2026-12-05 (user request): on Cloudinary the public id is the storage key alone, the folder is set only by `asset_folder` and the display name is the stored `fileName` (MU-6 to MU-8); a `media` field may limit the kinds it takes (MU-10). Amended 2026-12-06 (user request): a provider `s3` stores files on AWS S3 or Cloudflare R2 under `<prefix>/<storage key>` and serves them from a public URL (MU-12 to MU-15).

| # | Question | Recommendation |
|---|---|---|
| Q-MU1 | Is `<origin>_<hash8>.<ext>` only shown, or stored? | Stored: `file_library.file_name` holds it (API `fileName` too); storage keys stay UUIDv7 |
| Q-MU2 | Upload timeouts | Client 10 min (upload and replace only); Traefik readTimeout 15 min; Node requestTimeout 15 min. Amended 2026-11-03 (user, SQ-1, Q-UT3 option 2, ADR 0014): entrypoint readTimeout N = 5 min for every route; client 4 min (below N); Node requestTimeout 5 min; a separate `api-upload` router for the two upload routes with `api-inflight` and `upload-close` (`Connection: close`); cms-admin refreshes an access token that is about to expire (JWT `exp`) before each upload or replace; Traefik stays v3.6. Trade-off accepted: a 100 MB file needs about 3.5 Mbit/s upload to finish within 4 min |
| Q-MU3 | Extension-safe names in the upload dialog rows too? | Yes, same `FileName` component |
| Q-MU4 | Safari check | Manual by the user; no WebKit e2e project |
| Q-MU5 | Batch bar weight of sent bytes | 90 %; processing fills the last 10 % |
| Q-MU6 | Rename existing files to the new rule? | Yes: one Prisma SQL migration, idempotent, `file_name` only; checked at tier 3 through `deploy:migrate` |
| Q-MP1 | "Allow filtering the files that can be uploaded, default allow all": per `media` field, or one setting for the whole library? | Per `media` field: `allowedKinds`, absent = all kinds (MU-10). User 2026-12-05, as recommended |
| Q-MP2 | Which audio formats, and what size limit? | `mp3`, `m4a`, `wav`, `ogg` at 50 MB (MU-9). User 2026-12-05, as recommended |
| Q-MP3 | Cloudinary assets uploaded before MU-8 (public id `<folder>/<key>`): delete and purge them under the old id? | No fallback: delete and purge use the key alone; old test assets are removed by hand in the Cloudinary console (MU-8). User 2026-12-05, as recommended |
| Q-MP4 | "Show the right file name on Cloudinary": the display name only, or the public id too? | Display name only (MU-6); the public id and URL stay the UUIDv7 key (D12). User 2026-12-05, as recommended |
| Q-MP5 | Kind badge for audio and PDF on the card, like video? | Yes: audio and PDF get a kind badge on the card, from the same kind table as the icons (MU-11). User 2026-12-05, as recommended |
| Q-MP6 | After the owner narrows `allowedKinds`, may a document keep a file of a removed kind? | No: every save checks the field; the editor must replace or clear a file of a removed kind at the next save (MU-10). User 2026-12-05, as recommended |
| Q-S3-1 | One provider for AWS S3 and R2, or two? | One `s3` provider; R2 is chosen by `MEDIA_S3_ENDPOINT` (MU-12); rows record `s3`. User 2026-12-06, as recommended |
| Q-S3-2 | How is the R2 endpoint configured? | `MEDIA_S3_ENDPOINT` = `https://<account-id>.r2.cloudflarestorage.com` and `MEDIA_S3_REGION` = `auto` (default `auto`; AWS sets its region); path-style exactly when the endpoint is set. User 2026-12-06, as recommended |
| Q-S3-3 | Serving model: public URL, signed URL or cms-api proxy? | Public URL from `MEDIA_S3_PUBLIC_URL` (R2 custom domain, AWS CloudFront or public bucket; MU-13). User 2026-12-06, as recommended |
| Q-S3-4 | Object key naming? | `<MEDIA_S3_PREFIX>/<uuidv7>`, no extension; the stored name only in `Content-Disposition` (MU-12). User 2026-12-06, as recommended |
| Q-S3-5 | Do replace and purge delete objects? | Yes, as on Cloudinary: a replace keeps the old object until the purge job removes it after the grace period; a delete is soft and the purge removes the object (MU-14). User 2026-12-06, as recommended |
| Q-S3-6 | SDK? | `@aws-sdk/client-s3`, already a cms-api dependency (backups), one `PutObject` per file. User 2026-12-06, as recommended |
| Q-S3-7 | Env var names? | `MEDIA_S3_BUCKET`, `MEDIA_S3_REGION`, `MEDIA_S3_ENDPOINT`, `MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY`, `MEDIA_S3_PUBLIC_URL`, `MEDIA_S3_PREFIX` (like `MEDIA_LOCAL_*`), separate from the `BACKUP_STORAGE_*` keys, with their own bucket-scoped read-write token. User 2026-12-06, as recommended |
| Q-S3-8 | Thumbnails on S3? | `thumbnailUrl` = `url` for images, like the local provider (MU-13). User 2026-12-06, as recommended |
| Q-S3-9 | How do the web and cms-admin CSPs learn the S3 image origin? | Optional runtime keys `WEB_MEDIA_ORIGIN` (web) and `CSP_MEDIA_IMG_SRC` (cms-admin nginx), added beside Cloudinary (MU-15). User 2026-12-06, as recommended |
| Q-S3-10 | After a switch from Cloudinary to S3, what happens to existing files? | Nothing is copied; old rows keep their Cloudinary URLs; cms-api keeps accepting Cloudinary richtext images while a live `cloudinary` row exists; their objects are removed by hand (MU-15). User 2026-12-06, as recommended |

## Out of scope

Resumable or chunked uploads, direct browser-to-Cloudinary uploads, changing storage keys (D12), a WebKit e2e project.

From MU-12 to MU-15: copying files between providers; signed or private media URLs; image thumbnails or transforms on S3; multipart or direct browser-to-bucket uploads; creating or configuring the bucket, its public domain or its CORS from cms-api; storage APIs other than S3 (Google Cloud Storage, Azure Blob).

From MU-6 to MU-11: moving, renaming or re-uploading Cloudinary assets uploaded before MU-8; re-encoding or stripping tags of audio files; audio playback in cms-admin (the card shows the icon and opens the file link); audio on the public site (no web view renders it, and the web CSP is unchanged); limits per MIME type inside a kind; Cloudinary fixed-folder accounts.
