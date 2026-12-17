-- DocumentStudioService.uploadOutput(kind='preview') writes
-- previewImagePath, which had no column (Prisma error at runtime).
ALTER TABLE "DocumentJob" ADD COLUMN IF NOT EXISTS "previewImagePath" TEXT;
