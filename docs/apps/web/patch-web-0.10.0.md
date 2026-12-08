# DevOps patch: web, unreleased

What the deploy repo changes for web: S3 media ([media flow](../../flows/media/SPEC.md) MU-15) and the tag manager with analytics consent ([public-site flow](../../flows/public-site/SPEC.md) PS-14, PS-15). The repo version is set at the release; `release-tag` renames this note to it. Every key is optional: unset, web is unchanged.

| Item                | Deploy repo object | Change                                                                                                          | Target state                                                                                                                 |
| ------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1. Media origin env | `web` Deployment   | set `WEB_MEDIA_ORIGIN=https://<media host>`, the origin of `MEDIA_S3_PUBLIC_URL` (one `https:` origin, no path) | [configmaps.md](../../deployments/configmaps.md) section 4, [media-storage.md](../../deployments/media-storage.md) section 3 |
| 2. Tag manager env  | `web` Deployment   | set `WEB_GTM_ID=GTM-WQG2FLQK`                                                                                   | [configmaps.md](../../deployments/configmaps.md) section 4                                                                   |

## Order

Item 1: set it before or with `MEDIA_PROVIDER=s3` on cms-api ([patch-cms-api-unreleased.md](../cms-api/patch-cms-api-unreleased.md)), then roll `web` out.

Item 2:

1. After cms-api's content migration (`module-consent`, [patch-cms-api-unreleased.md](../cms-api/patch-cms-api-unreleased.md)), publish the `Consent Banner` text in cms-admin.
2. In GTM, add a trigger exception so no page view fires on `/cv` paths.
3. Set the key and roll `web` out.

## Checks

```sh
kubectl -n <ns> rollout status deploy/web
curl -sI https://<domain>/ | grep -i content-security-policy   # img-src lists the media origin; with item 2 the Google sources show
curl -sI https://<domain>/cv/b/<id> | grep -i content-security-policy   # no Google source
```

A web that exits at start naming `WEB_MEDIA_ORIGIN` or `WEB_GTM_ID` has a malformed value. A fresh browser sends no Google request before Accept.

## Rollback

Remove the key and roll `web` out. Item 1: the extra origin leaves `img-src`, and images on the bucket stop showing on the public site. Item 2: the banner and the Google sources leave.
