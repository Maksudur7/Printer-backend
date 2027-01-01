-- Brings a database built by the earlier migrations in line with
-- schema.prisma. Safe to run on a database that already matches: every
-- statement either drops-if-present or sets the same value again.
-- Changes rules and column defaults only; no rows are changed or removed.

-- Foreign keys: recreate with the delete/update rules the schema declares.
ALTER TABLE "Printer" DROP CONSTRAINT IF EXISTS "Printer_kioskId_fkey";
ALTER TABLE "Printer" ADD CONSTRAINT "Printer_kioskId_fkey" FOREIGN KEY ("kioskId") REFERENCES "Kiosk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Order" DROP CONSTRAINT IF EXISTS "Order_customerId_fkey";
ALTER TABLE "Order" ADD CONSTRAINT "Order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Payment" DROP CONSTRAINT IF EXISTS "Payment_orderId_fkey";
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PhotoJob" DROP CONSTRAINT IF EXISTS "PhotoJob_orderId_fkey";
ALTER TABLE "PhotoJob" ADD CONSTRAINT "PhotoJob_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PhotoJob" DROP CONSTRAINT IF EXISTS "PhotoJob_customerId_fkey";
ALTER TABLE "PhotoJob" ADD CONSTRAINT "PhotoJob_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DesignJob" DROP CONSTRAINT IF EXISTS "DesignJob_orderId_fkey";
ALTER TABLE "DesignJob" ADD CONSTRAINT "DesignJob_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DesignJob" DROP CONSTRAINT IF EXISTS "DesignJob_customerId_fkey";
ALTER TABLE "DesignJob" ADD CONSTRAINT "DesignJob_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DocumentJob" DROP CONSTRAINT IF EXISTS "DocumentJob_orderId_fkey";
ALTER TABLE "DocumentJob" ADD CONSTRAINT "DocumentJob_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DocumentJob" DROP CONSTRAINT IF EXISTS "DocumentJob_customerId_fkey";
ALTER TABLE "DocumentJob" ADD CONSTRAINT "DocumentJob_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ReprintLog" DROP CONSTRAINT IF EXISTS "ReprintLog_orderId_fkey";
ALTER TABLE "ReprintLog" ADD CONSTRAINT "ReprintLog_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PrintJob" DROP CONSTRAINT IF EXISTS "PrintJob_orderId_fkey";
ALTER TABLE "PrintJob" ADD CONSTRAINT "PrintJob_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Column defaults.
ALTER TABLE "Customer" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DesignJob" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DocumentJob" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "PhotoJob" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "PrintJob" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Printer" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "ReprintLog" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "User" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Order" ALTER COLUMN "pageCount" SET DEFAULT 1;
ALTER TABLE "IdempotencyRecord" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "RefundRequest" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "Template" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "TemplateJob" ALTER COLUMN "updatedAt" DROP DEFAULT;
