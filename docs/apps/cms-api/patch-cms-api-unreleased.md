# DevOps patch: cms-api, unreleased

What the deploy repo changes for the S3 media provider (AWS S3 and Cloudflare R2; [media flow](../../flows/media/SPEC.md) MU-12 to MU-15) and the consent text type and the site footer type ([public-site flow](../../flows/public-site/SPEC.md) PS-15, PS-17). The repo version is set at the release; `release-tag` renames this note to it. Every item is optional: an install that keeps `MEDIA_PROVIDER=cloudinary` changes nothing, apart from the migrations in items 3, 5 and 6.

| Item                 | Deploy repo object                          | Change                                                                                                                                                                                    | Target state                                               |
| -------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1. Secret keys       | `cms-api-secrets`                           | add `MEDIA_S3_ACCESS_KEY_ID` and `MEDIA_S3_SECRET_ACCESS_KEY` (a media-bucket read-write token, not the backup token)                                                                     | [secrets.md](../../deployments/secrets.md) section 1       |
| 2. ConfigMap keys    | `cms-api-config`                            | set `MEDIA_PROVIDER=s3`, `MEDIA_S3_BUCKET`, `MEDIA_S3_PUBLIC_URL`; optional `MEDIA_S3_ENDPOINT`, `MEDIA_S3_REGION`, `MEDIA_S3_PREFIX`                                                     | [configmaps.md](../../deployments/configmaps.md) section 1 |
| 3. Enum migration    | init container `migrate` (`deploy:migrate`) | none to write: the release adds `s3` to the `media_provider` enum (additive); it runs with the usual migration                                                                            | [release.md](../../deployments/release.md)                 |
| 4. Bucket            | the storage dashboard                       | create the bucket, public read through the public URL, the token, the lifecycle rule for old versions                                                                                     | [media-storage.md](../../deployments/media-storage.md)     |
| 5. Consent text type | init container `migrate` (`deploy:migrate`) | none to write: the release adds the single type `module-consent` (additive); it runs with the usual migration; no other action                                                            | [release.md](../../deployments/release.md)                 |
| 6. Site footer type  | init container `migrate` (`deploy:migrate`) | none to write: the release adds the single type `module-footer` (additive, no data); it runs with the usual migration; then fill and publish `Site Footer` in cms-admin; no other action  | [release.md](../../deployments/release.md)                 |
| 7. Account avatar    | init container `migrate` (`deploy:migrate`) | none to write: the release adds the nullable column `accounts.avatar_media_id` (FK to `file_library`, index; additive, no data change); it runs with the usual migration; no other action | [release.md](../../deployments/release.md)                 |

## Order

1. Release the new image; the migration runs first and changes no data.
2. Prepare the bucket and items 1 and 2, then restart `cms-api` to read them. Apply the web and cms-admin notes ([web](../web/patch-web-unreleased.md), [cms-admin](../cms-admin/patch-cms-admin-unreleased.md)) before or together with item 2, so the sites accept the new origin.

## Checks

```sh
kubectl -n <ns> rollout status deploy/cms-api
kubectl -n <ns> logs deploy/cms-api | head   # no start error naming a MEDIA_S3_* key
```

Then upload, replace and delete an image as in [media-storage.md](../../deployments/media-storage.md) section 5.

## Rollback

Set `MEDIA_PROVIDER` back to the old value and remove the `MEDIA_S3_*` keys. Files stored on S3 meanwhile keep rows of provider `s3` and stop being served by an image that does not know them, so move back only before real uploads, or keep the new image. The enum value stays in the database; it is harmless.
