-- The reviewer role starts empty (RV-6, Q-RVC5): its rows are deleted and the Owner grants what
-- reviewers may read. The role keeps its seeded marker, so the seed never refills it.
-- Down path (manual; Prisma has no down migrations): the old defaults were `*` read and `media` read.
-- down: INSERT INTO "permissions" ("role_id", "subject", "action") SELECT "id", s, 'read' FROM "roles", unnest(ARRAY['*', 'media']) AS s WHERE "slug" = 'reviewer';
-- down: UPDATE "roles" SET "policy_version" = "policy_version" + 1 WHERE "slug" = 'reviewer';

DELETE FROM "permissions" WHERE "role_id" IN (SELECT "id" FROM "roles" WHERE "slug" = 'reviewer');

UPDATE "roles" SET "policy_version" = "policy_version" + 1 WHERE "slug" = 'reviewer';
