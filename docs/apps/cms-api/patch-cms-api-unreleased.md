# DevOps patch: cms-api, unreleased

What the deploy repo drops now that the owner is created only through the setup route ([owner-setup flow](../../flows/owner-setup/SPEC.md) OS-1), the one data step of removing the `page-cv-a` content type, and the audit log request context ([security-audit flow](../../flows/security-audit/SPEC.md) SA-8 to SA-15: items 4 and 5). The repo version is set at the release; `release-tag` renames this note to it.

| Item                                                    | Deploy repo object                                | Change                                                                                                                                                                                                                                                  | Target state                                                                                 |
| ------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 1. Owner CLI job                                        | any Job, CronJob, init step or runbook step       | remove every `owner:bootstrap` call; the command no longer exists                                                                                                                                                                                       | [devops-runbook.md](../../deployments/devops-runbook.md) section 5.1                         |
| 2. Owner env keys                                       | `cms-api-config`, `cms-api-secrets`, any env file | remove `OWNER_EMAIL` and `OWNER_DISPLAY_NAME`; cms-api no longer reads them                                                                                                                                                                             | [secrets.md](../../deployments/secrets.md), [configmaps.md](../../deployments/configmaps.md) |
| 3. Migration 0042                                       | init container `migrate` (no manifest change)     | none to the objects; the rollout runs `0042_page_cv_a_delete.sql`, which drops the `content.page_cv_a*` tables with their rows                                                                                                                          | [database.md](../../deployments/database.md), [backups.md](../../deployments/backups.md)     |
| 4. Proof secret                                         | `cms-api-secrets`                                 | add the optional `WEB_BFF_PROOF_SECRET` (same value as `web-secrets`; `openssl rand -base64 48`, at least 32 bytes). Unset: web sign-ins are recorded as `api`                                                                                          | [secrets.md](../../deployments/secrets.md) section 4                                         |
| 5. Migration `20261231090000_audit_log_request_context` | init container `migrate` (no manifest change)     | none to the objects; the rollout adds seven nullable columns (`request_id`, `origin`, `user_agent`, `ip_hash`, `auth_method`, `failure_reason`, `changes`) and the index `audit_logs_action_created_at_idx` to `audit_logs`; no existing row is changed | [database.md](../../deployments/database.md), [release.md](../../deployments/release.md)     |

## Lost owner

An install with no live owner row: set `OWNER_SETUP_TOKEN` in `cms-api-secrets`, roll out cms-api, create the owner on `https://admin.<domain>/setup`, then remove the token and restart. Steps: [devops-runbook.md](../../deployments/devops-runbook.md) section 5.1. `owner:reset-2fa` is unchanged.

## Removed content type page-cv-a (migration 0042)

- **No deploy repo object changes.** The `migrate` init container applies `apps/cms-api/content/migrations/0042_page_cv_a_delete.sql` on the first rollout of this release. It drops the eight `content.page_cv_a*` tables and every row in them; the web route `/cv/<id>`, its BFF route and the `page-cv-a` type are gone, so no client reads them.
- **Order:** take a database dump first ([backups.md](../../deployments/backups.md)), then roll out cms-api (the init container migrates), then web and cms-admin.
- **Checks:** the init container ends without error; `GET /content/page-cv-a` answers 404 and `content.page_cv_a` no longer exists; `GET /content-types` lists no `page-cv-a`. A role or API token that still names `page-cv-a` grants nothing.
- **Rollback:** the migration is not reversible. Restore the pre-rollout dump and redeploy the previous cms-api image; a dropped CV-A document comes back only from that dump.

## Content values over the new caps

- **What changes:** a write refuses a `text` value over 1,000 characters, a `string` over 20,000, a `richtext` over 200,000 and a `json` value over 64 KiB or nested deeper than 20 levels ([canonical-values.md](../../global/reference/canonical-values.md) "Input caps"). Stored values are not touched: a document over a cap stays readable and can be published, unpublished and discarded, but the field cannot be saved again until it is shortened.
- **No deploy repo object changes.**
- **Before the rollout**, count such values on production with this read-only query (run it with a read-only role or in a read-only transaction; it reads every content table once). No row means nothing to do. All three text types share one column type, so read the count of the type the field has in `content/schemas/<slug>/schema.json`: `over_text`, `over_string` or `over_richtext`. `over_json` may count a value slightly under 64 KiB, because PostgreSQL prints spaces that the API does not count.

```sql
with columns as (
  select table_name, column_name, data_type
  from information_schema.columns
  where table_schema = 'content' and table_name not like '\_%' and data_type in ('text', 'jsonb')
), counted as (
  select table_name, column_name, data_type,
    query_to_xml(
      case data_type
        when 'text' then format(
          'select count(*) filter (where char_length(%1$I) > 1000) as over_text,
                  count(*) filter (where char_length(%1$I) > 20000) as over_string,
                  count(*) filter (where char_length(%1$I) > 200000) as over_richtext,
                  0 as over_json from content.%2$I', column_name, table_name)
        else format(
          'select 0 as over_text, 0 as over_string, 0 as over_richtext,
                  count(*) filter (where octet_length(%1$I::text) > 65536 or jsonb_path_exists(%1$I,
                    ''strict $.**{20 to last} ? (@.type() == "array" || @.type() == "object")'')) as over_json
           from content.%2$I', column_name, table_name)
      end, false, true, '') as result
  from columns
), numbers as (
  select table_name, column_name, data_type,
    (xpath('/row/over_text/text()', result))[1]::text::int as over_text,
    (xpath('/row/over_string/text()', result))[1]::text::int as over_string,
    (xpath('/row/over_richtext/text()', result))[1]::text::int as over_richtext,
    (xpath('/row/over_json/text()', result))[1]::text::int as over_json
  from counted
)
select * from numbers where over_text + over_json > 0 order by table_name, column_name;
```

- **Component items:** a write of one document also refuses more than 200 component items in all. A document that holds more stays readable, but it is saved again only with fewer items.
