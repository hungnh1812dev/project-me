-- RV-16, D32: why a reviewer session ended. `idle` for an idle end, null for every other end.
-- down: ALTER TABLE "reviewer_sessions" DROP COLUMN "end_reason";

ALTER TABLE "reviewer_sessions" ADD COLUMN "end_reason" TEXT;
