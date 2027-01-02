# Media storage

Target state for the deploy repo when media files live in an S3-compatible bucket (AWS S3 or Cloudflare R2) instead of Cloudinary. Requirements: [media flow](../flows/media/SPEC.md) MU-12 to MU-15. Key meanings and defaults: [env-vars.md](../global/reference/env-vars.md). Where each key goes: [secrets.md](secrets.md) section 1 and [configmaps.md](configmaps.md) sections 1, 2, 4 and 5. Every key is optional: an install that keeps `MEDIA_PROVIDER=cloudinary` changes nothing.

## 1. Choose the provider

Set `MEDIA_PROVIDER=s3` in `cms-api-config`, with the keys of the store below. cms-api stops at start, naming the key, when a required one is missing or malformed. It makes no call to the bucket at start.

| Store         | `MEDIA_S3_ENDPOINT`                             | `MEDIA_S3_REGION` | `MEDIA_S3_PUBLIC_URL`                                                          |
| ------------- | ----------------------------------------------- | ----------------- | ------------------------------------------------------------------------------ |
| Cloudflare R2 | `https://<account-id>.r2.cloudflarestorage.com` | `auto`            | a custom domain bound to the bucket; the `r2.dev` host only outside production |
| AWS S3        | unset                                           | the bucket region | a CloudFront distribution in front of the bucket, or the bucket's public host  |

`MEDIA_S3_PUBLIC_URL` is an absolute `https:` URL with no credentials, query, fragment or trailing slash. `MEDIA_S3_PREFIX` (optional) is one or more path segments of `[a-z0-9-]`; files are stored as `<prefix>/<storage key>`.

## 2. The bucket

- **Public read is a bucket setting.** cms-api sends no ACL. Make the objects readable through `MEDIA_S3_PUBLIC_URL` (R2: the custom domain; AWS: the CloudFront origin access or a bucket policy).
- **Token:** a bucket-scoped read-write token of the media bucket (put and delete objects), kept apart from the backup tokens ([backups.md](backups.md)); its two values go into `cms-api-secrets` as `MEDIA_S3_ACCESS_KEY_ID` and `MEDIA_S3_SECRET_ACCESS_KEY`.
- **No CORS rule:** cms-api uploads server-side; browsers only read through the public URL.
- **Versioning and lifecycle:** cms-api does not rely on bucket versioning. With versioning on, a purged object keeps its old versions; add a lifecycle rule that expires non-current versions, or storage grows.

## 3. The origin on the sites

The origin of `MEDIA_S3_PUBLIC_URL` (scheme and host, no path) is the value of both optional runtime keys; each accepts one `https:` origin and stops the container or server at start on a malformed one:

| App       | Key                 | Where                                                                |
| --------- | ------------------- | -------------------------------------------------------------------- |
| web       | `WEB_MEDIA_ORIGIN`  | `web` Deployment env ([configmaps.md](configmaps.md) section 4)      |
| cms-admin | `CSP_MEDIA_IMG_SRC` | `cms-admin` container env ([configmaps.md](configmaps.md) section 5) |

Unset, web serves Cloudinary images only; cms-admin's `img-src` already allows any `https:` source.

## 4. Switching from Cloudinary

A switch copies nothing: files already on Cloudinary stay there, and their rows keep provider `cloudinary`. New uploads go to the bucket. Keep the Cloudinary keys and `res.cloudinary.com` reachable while any such file is in use; cms-api keeps accepting the Cloudinary origin in richtext while a live Cloudinary row exists. The purge job removes only objects of the active provider and skips the other rows.

## 5. Checks

Upload an image in cms-admin, open it in the library and on a public page that uses it, then replace and delete it: the object appears in the bucket under `<prefix>/<storage key>` and the purge removes the old one after the grace period. Details of the roll-out: [patch-cms-api-unreleased.md](../apps/cms-api/patch-cms-api-unreleased.md).
