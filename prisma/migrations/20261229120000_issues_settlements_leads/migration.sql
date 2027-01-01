-- Additive only: one empty column and three new tables. No row changes.
ALTER TABLE "Payment" ADD COLUMN "commissionRate" DECIMAL(5,2);

CREATE TABLE "OrderIssue" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kioskId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "resolvedBy" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderIssue_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OrderIssue_orderId_key" ON "OrderIssue"("orderId");
CREATE INDEX "OrderIssue_status_createdAt_idx" ON "OrderIssue"("status", "createdAt");
CREATE INDEX "OrderIssue_kioskId_status_idx" ON "OrderIssue"("kioskId", "status");
ALTER TABLE "OrderIssue" ADD CONSTRAINT "OrderIssue_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ShopSettlement" (
    "id" TEXT NOT NULL,
    "kioskId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "recordedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopSettlement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ShopSettlement_kioskId_createdAt_idx" ON "ShopSettlement"("kioskId", "createdAt");

CREATE TABLE "ShopLead" (
    "id" TEXT NOT NULL,
    "shopName" TEXT NOT NULL,
    "ownerName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopLead_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ShopLead_phone_key" ON "ShopLead"("phone");
CREATE INDEX "ShopLead_status_createdAt_idx" ON "ShopLead"("status", "createdAt");
