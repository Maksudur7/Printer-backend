-- Template library: CV/application/letter/legal/official/design templates.
-- body = HTML with {{key}} placeholders; fields/margins are JSONB.
CREATE TABLE IF NOT EXISTS "Template" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subcategory" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'bn',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "fields" JSONB NOT NULL,
    "body" TEXT NOT NULL,
    "style" TEXT NOT NULL DEFAULT '',
    "paper" TEXT NOT NULL DEFAULT 'A4',
    "orientation" TEXT NOT NULL DEFAULT 'portrait',
    "margins" JSONB NOT NULL DEFAULT '{}',
    "font" TEXT NOT NULL DEFAULT 'Hind Siliguri',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "source" TEXT NOT NULL DEFAULT 'builtin',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Template_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Template_slug_key" ON "Template"("slug");
CREATE INDEX IF NOT EXISTS "Template_category_subcategory_idx" ON "Template"("category", "subcategory");
CREATE INDEX IF NOT EXISTS "Template_category_language_active_idx" ON "Template"("category", "language", "active");
CREATE INDEX IF NOT EXISTS "Template_active_idx" ON "Template"("active");
