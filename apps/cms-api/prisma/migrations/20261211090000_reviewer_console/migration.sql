-- Down path (manual; Prisma has no down migrations). Run as one transaction, then
-- delete the row of _prisma_migrations for this migration. Rows made under the new
-- entry form (visitor_role NULL) get an empty role first; their note_html is lost.
-- down: UPDATE "reviewer_sessions" SET "visitor_role" = '' WHERE "visitor_role" IS NULL;
-- down: DROP INDEX "reviewer_sessions_ended_at_last_active_at_idx";
-- down: DROP INDEX "reviewer_sessions_pass_hash_key";
-- down: ALTER TABLE "reviewer_sessions" ALTER COLUMN "visitor_role" SET NOT NULL, DROP COLUMN "ended_at", DROP COLUMN "note_html", DROP COLUMN "pass_hash", DROP COLUMN "reviewer_key", DROP COLUMN "ua_hmac";

-- AlterTable
ALTER TABLE "reviewer_sessions" ADD COLUMN     "ended_at" TIMESTAMPTZ(6),
ADD COLUMN     "note_html" VARCHAR(2000),
ADD COLUMN     "pass_hash" CHAR(64),
ADD COLUMN     "reviewer_key" TEXT,
ADD COLUMN     "ua_hmac" TEXT,
ALTER COLUMN "visitor_role" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "reviewer_sessions_pass_hash_key" ON "reviewer_sessions"("pass_hash");

-- CreateIndex
CREATE INDEX "reviewer_sessions_ended_at_last_active_at_idx" ON "reviewer_sessions"("ended_at", "last_active_at");
