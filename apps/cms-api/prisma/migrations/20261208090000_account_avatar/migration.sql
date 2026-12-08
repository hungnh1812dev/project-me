-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "avatar_media_id" INTEGER;

-- CreateIndex
CREATE INDEX "accounts_avatar_media_id_idx" ON "accounts"("avatar_media_id");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_avatar_media_id_fkey" FOREIGN KEY ("avatar_media_id") REFERENCES "file_library"("id") ON DELETE SET NULL ON UPDATE CASCADE;
