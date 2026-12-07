# DevOps patch: web, unreleased

What the deploy repo changes for web with S3 media ([media flow](../../flows/media/SPEC.md) MU-15). The repo version is set at the release; `release-tag` renames this note to it. The key is optional: unset, web is unchanged.

| Item                | Deploy repo object | Change                                                                                                          | Target state                                                                                                                 |
| ------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1. Media origin env | `web` Deployment   | set `WEB_MEDIA_ORIGIN=https://<media host>`, the origin of `MEDIA_S3_PUBLIC_URL` (one `https:` origin, no path) | [configmaps.md](../../deployments/configmaps.md) section 4, [media-storage.md](../../deployments/media-storage.md) section 3 |

## Order

Set it before or with `MEDIA_PROVIDER=s3` on cms-api ([patch-cms-api-unreleased.md](../cms-api/patch-cms-api-unreleased.md)), then roll `web` out.

## Checks

```sh
kubectl -n <ns> rollout status deploy/web
curl -sI https://<domain>/ | grep -i content-security-policy   # img-src lists the media origin
```

A web that exits at start naming `WEB_MEDIA_ORIGIN` has a malformed value (not a bare `https:` origin).

## Rollback

Remove the key and roll `web` out; the extra origin leaves `img-src`, and images on the bucket stop showing on the public site.
