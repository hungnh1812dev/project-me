# DevOps patch: cms-admin, unreleased

What the deploy repo changes for cms-admin with S3 media ([media flow](../../flows/media/SPEC.md) MU-15). The repo version is set at the release; `release-tag` renames this note to it. The key is optional: unset, the CSP is unchanged.

| Item                | Deploy repo object        | Change                                                                                                           | Target state                                                                                                                 |
| ------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1. Media origin env | `cms-admin` container env | set `CSP_MEDIA_IMG_SRC=https://<media host>`, the origin of `MEDIA_S3_PUBLIC_URL` (one `https:` origin, no path) | [configmaps.md](../../deployments/configmaps.md) section 5, [media-storage.md](../../deployments/media-storage.md) section 3 |

## Order

Set it before or with `MEDIA_PROVIDER=s3` on cms-api ([patch-cms-api-unreleased.md](../cms-api/patch-cms-api-unreleased.md)), then roll `cms-admin` out.

## Checks

```sh
kubectl -n <ns> rollout status deploy/cms-admin
curl -sI https://admin.<domain>/ | grep -i content-security-policy   # img-src lists the media origin
```

A container that exits at start naming `CSP_MEDIA_IMG_SRC` has a malformed value.

## Rollback

Remove the key and roll `cms-admin` out; bucket images stop showing in the admin.
