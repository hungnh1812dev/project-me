# media-provider
Done: 2026-12-05 · Commits: 71f1c7b4..76d7e905 (19) · Apps / packages: cms-api, cms-admin, form-commons, e2e

## Overview
Cloudinary uploads keep the stored file name and the configured folder, with the key alone as public id. Audio files (mp3, m4a, wav, ogg; 50 MB) upload, list and show kind icons and badges. An owner limits a media field to some file kinds (image, pdf, video, audio) in the schema builder; cms-api refuses document writes of another kind, and the field's picker and upload offer only the allowed kinds.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Cloudinary names and audio files | Stored name, folder and key-only public id; audio in allowlists, media feature, icons and badges | MP-1 to MP-4, MP-12, MP-13 |
| Allowed file kinds per media field | allowedKinds in the definition format; document writes, kind filter, schema builder popup, picker and upload respect it | MP-6 to MP-11 |

## Structure
- apps/cms-api: src (30 files), content (1), test (4)
- apps/cms-admin: src (32 files)
- apps/e2e: tests (4)
- packages/form-commons: src (3)
- docs: flows/media (3), global/reference (3), modules/cms-admin (4), modules/cms-api (3), modules/form-commons, modules/content-schema.md, modules/MODULES.md
- Root: CHANGELOG.md, SPEC.md

## Major issues
None
