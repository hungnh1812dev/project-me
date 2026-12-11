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
