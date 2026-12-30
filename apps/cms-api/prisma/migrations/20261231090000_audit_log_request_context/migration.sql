-- SA-8, SA-10, SA-11, SA-13: request context, sign-in method, failure reason and changes on audit rows.
-- Columns are nullable and no existing row is touched (no backfill).
-- down: DROP INDEX "audit_logs_action_created_at_idx"; ALTER TABLE "audit_logs" DROP COLUMN "request_id", DROP COLUMN "origin", DROP COLUMN "user_agent", DROP COLUMN "ip_hash", DROP COLUMN "auth_method", DROP COLUMN "failure_reason", DROP COLUMN "changes";

ALTER TABLE "audit_logs"
  ADD COLUMN "request_id" TEXT,
  ADD COLUMN "origin" TEXT,
  ADD COLUMN "user_agent" VARCHAR(512),
  ADD COLUMN "ip_hash" CHAR(64),
  ADD COLUMN "auth_method" TEXT,
  ADD COLUMN "failure_reason" TEXT,
  ADD COLUMN "changes" JSONB;

CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at");
