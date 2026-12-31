# DevOps patch: web, unreleased

What the deploy repo changes for web: the proof secret that lets cms-api record a sign-in as coming from the web app ([security-audit flow](../../flows/security-audit/SPEC.md) SA-15). The repo version is set at the release; `release-tag` renames this note to it. The key is optional: unset, web is unchanged and cms-api records web sign-ins as `api`.

| Item                | Deploy repo object | Change                                                                                                                                                           | Target state                                                                                       |
| ------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1. Proof secret env | `web-secrets`      | add `WEB_BFF_PROOF_SECRET`, the same value as in `cms-api-secrets` (`openssl rand -base64 48`, at least 32 bytes); never a ConfigMap value, never `NEXT_PUBLIC_` | [secrets.md](../../deployments/secrets.md) section 4, [web.md](../../deployments/web.md) section 4 |

## Order

Set the same value in `cms-api-secrets` ([patch-cms-api-unreleased.md](../cms-api/patch-cms-api-unreleased.md) item 4) and `web-secrets`, then roll out cms-api and `web`. Until both run the new value, web sign-ins are recorded as `api`; nothing else breaks.

## Checks

```sh
kubectl -n <ns> rollout status deploy/web
```

Sign in on the public site, then read the newest `auth.login` row in the owner's audit log page: its origin is `web`. A web that exits at start naming `WEB_BFF_PROOF_SECRET` has a value under 32 bytes.

## Rollback

Remove the key from `web-secrets` and roll `web` out; cms-api then records web sign-ins as `api`.
