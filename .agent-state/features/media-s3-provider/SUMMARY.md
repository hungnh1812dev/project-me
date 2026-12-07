# Media S3 provider
Done: 2026-12-07 · Commits: a39da8e8..d28f4745 · Apps / packages: cms-api, web, cms-admin

## Overview
With `MEDIA_PROVIDER=s3`, cms-api stores, serves, replaces, deletes and purges media on AWS S3 or Cloudflare R2 (custom domain supported). The web and cms-admin CSPs accept the configured media origin, and a switch away from Cloudinary keeps older richtext savable. With the new keys unset, every app behaves as before.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| S3 storage adapter | Stores, serves by public URL, replaces, deletes (not-found tolerant) and purges files on S3/R2; `s3` provider value with enum migration | S3P-1 |
| S3 configuration | `MEDIA_PROVIDER=s3` keys; startup refuses missing keys, unset or auto region without endpoint, http endpoint or public URL in production; secrets masked | S3P-2 |
| S3 integration tests | Upload, replace, purge and migration against the shared S3 stand-in | S3P-3 |
| Richtext after a switch | Richtext images keep the Cloudinary origin while a live Cloudinary file exists | S3P-4 |
| Web media origin | Optional `WEB_MEDIA_ORIGIN` in CSP img-src, richtext check and header icon | S3P-5 |
| cms-admin media origin | Optional `CSP_MEDIA_IMG_SRC` in img-src, with a script test | S3P-6 |
| Deploy docs and change log | Deploy page, Secret and ConfigMap keys, `-unreleased` patch notes, change log items | S3P-7 |

## Structure
```
apps/
  cms-api/
    prisma/migrations/20261207090000_media_provider_s3/   (new)
    prisma/schema.prisma
    src/config/        Config.constants, Env.schema, Env.rules, AppConfig.setup, ConfigSummary.rules (+ specs)
    src/modules/media/ Media.module, adapters/S3.adapter (new, + spec), Cloudinary.adapter,
                       PrismaMedia.repository, application/ (DocumentMedia, ReplaceMediaFile, UploadMedia, Media.port),
                       domain/Media.constants (+ specs)
    src/modules/documents/application/DocumentsCommand.service (+ spec)
    test/fixtures/S3StandIn.fixture.ts                    (new)
    test/integration/MediaS3.integration.spec.ts          (new)
    test/integration/S3BackupStorage.integration.spec.ts
    .env.example
  web/
    src/configs/Server.env (+ test)
    src/features/site-header/SiteHeader.server (+ test)
    src/libs/SafeRichtext.server.ts, src/proxy.ts
    src/utils/ContentSecurityPolicy.rules, SafeRichtext.rules (+ tests)
    test/Vitest.setup.ts
    .env.example, README.md
  cms-admin/
    nginx/15-security-headers.sh (+ .test.sh), security-headers.inc.template
    README.md
docs/
  apps/cms-api/patch-cms-api-unreleased.md  (new)
  apps/cms-admin/patch-cms-admin-unreleased.md  (new)
  apps/web/patch-web-unreleased.md  (new)
  deployments/media-storage.md  (new), configmaps.md, devops-runbook.md, secrets.md
  modules/MODULES.md, cms-api/config.md, cms-api/media.md, web/site-header.md
CHANGELOG.md
```

## Major issues
None
