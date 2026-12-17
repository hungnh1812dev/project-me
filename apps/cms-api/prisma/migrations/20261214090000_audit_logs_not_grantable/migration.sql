-- audit_logs is no grantable subject (SA-1): the audit log is owner-only by a hard check, so stored
-- grants and token scope entries naming it are removed. No route ever read them. Writes no audit row.
-- Idempotent: a second run finds nothing to change.
-- Down path (manual; Prisma has no down migrations): the removed grants are not recoverable.

UPDATE "roles" SET "policy_version" = "policy_version" + 1
WHERE "id" IN (SELECT "role_id" FROM "permissions" WHERE "subject" = 'audit_logs');

DELETE FROM "permissions" WHERE "subject" = 'audit_logs';

UPDATE "api_tokens"
SET "scope" = jsonb_set(
  "scope",
  '{permissions}',
  COALESCE(
    (
      SELECT jsonb_agg(entry)
      FROM jsonb_array_elements("scope" -> 'permissions') AS entry
      WHERE entry ->> 'subject' IS DISTINCT FROM 'audit_logs'
    ),
    '[]'::jsonb
  )
)
WHERE jsonb_typeof("scope" -> 'permissions') = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements("scope" -> 'permissions') AS entry
    WHERE entry ->> 'subject' = 'audit_logs'
  );
