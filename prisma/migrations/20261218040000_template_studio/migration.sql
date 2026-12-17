-- Template Studio: dynamic-template orders rendered by the kiosk agent
-- (render_template_job -> template_rendered) after payment.
ALTER TYPE "ServiceType" ADD VALUE IF NOT EXISTS 'TEMPLATE_STUDIO';

DO $$ BEGIN
    CREATE TYPE "TemplateJobStatus" AS ENUM ('PENDING', 'RENDERING', 'READY', 'PRINTING', 'COMPLETED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "TemplateJob" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "orderId" TEXT,
    "customerId" TEXT,
    "kioskId" TEXT NOT NULL,
    "templateId" TEXT,
    "templateSlug" TEXT NOT NULL,
    "templateTitle" TEXT NOT NULL,
    "templateSnapshot" JSONB NOT NULL,
    "values" JSONB NOT NULL,
    "outputFilePath" TEXT,
    "previewImagePath" TEXT,
    "copyCount" INTEGER NOT NULL DEFAULT 1,
    "isColor" BOOLEAN NOT NULL DEFAULT false,
    "paperSize" TEXT NOT NULL DEFAULT 'A4',
    "orientation" TEXT NOT NULL DEFAULT 'portrait',
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "clientRequestId" TEXT,
    "status" "TemplateJobStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "reprintCount" INTEGER NOT NULL DEFAULT 0,
    "lastReprintAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TemplateJob_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TemplateJob_token_key" ON "TemplateJob"("token");
CREATE UNIQUE INDEX IF NOT EXISTS "TemplateJob_orderId_key" ON "TemplateJob"("orderId");
CREATE UNIQUE INDEX IF NOT EXISTS "TemplateJob_clientRequestId_key" ON "TemplateJob"("clientRequestId");
CREATE INDEX IF NOT EXISTS "TemplateJob_token_idx" ON "TemplateJob"("token");
CREATE INDEX IF NOT EXISTS "TemplateJob_customerId_idx" ON "TemplateJob"("customerId");
CREATE INDEX IF NOT EXISTS "TemplateJob_kioskId_idx" ON "TemplateJob"("kioskId");
CREATE INDEX IF NOT EXISTS "TemplateJob_templateSlug_idx" ON "TemplateJob"("templateSlug");
CREATE INDEX IF NOT EXISTS "TemplateJob_status_idx" ON "TemplateJob"("status");

DO $$ BEGIN
    ALTER TABLE "TemplateJob" ADD CONSTRAINT "TemplateJob_orderId_fkey"
        FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE "TemplateJob" ADD CONSTRAINT "TemplateJob_customerId_fkey"
        FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE "TemplateJob" ADD CONSTRAINT "TemplateJob_kioskId_fkey"
        FOREIGN KEY ("kioskId") REFERENCES "Kiosk"("deviceId") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
