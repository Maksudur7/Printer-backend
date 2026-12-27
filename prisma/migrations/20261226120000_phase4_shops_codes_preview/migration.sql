-- A shop is not "on", and its paper and ink are unknown, until its PC connects.
ALTER TABLE "Kiosk" ALTER COLUMN "status" SET DEFAULT 'OFFLINE';
ALTER TABLE "Kiosk" ALTER COLUMN "paperLevel" DROP NOT NULL, ALTER COLUMN "paperLevel" DROP DEFAULT;
ALTER TABLE "Kiosk" ALTER COLUMN "inkLevel" DROP NOT NULL, ALTER COLUMN "inkLevel" DROP DEFAULT;
ALTER TABLE "Kiosk" ALTER COLUMN "lastHeartbeat" DROP NOT NULL, ALTER COLUMN "lastHeartbeat" DROP DEFAULT;

-- The customer's preview was flagged by the AI: staff must look before printing.
ALTER TABLE "PhotoJob" ADD COLUMN "previewFlagged" BOOLEAN NOT NULL DEFAULT false;
-- The unprocessed crop, so staff can bring back anything the AI cut off.
ALTER TABLE "PhotoJob" ADD COLUMN "restoreImagePath" TEXT;

-- History codes, shared by every server process.
CREATE TABLE "OtpCode" (
    "phone" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OtpCode_pkey" PRIMARY KEY ("phone")
);
