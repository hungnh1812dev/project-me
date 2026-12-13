-- Owner switch-off frees every seat at once without back-dating `ended_at` (RV-5).
-- down: ALTER TABLE "reviewer_sessions" DROP COLUMN "seat_released_at";

ALTER TABLE "reviewer_sessions" ADD COLUMN "seat_released_at" TIMESTAMPTZ(6);
