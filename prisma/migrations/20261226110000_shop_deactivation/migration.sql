-- Removing a shop now deactivates it, so its orders and payments stay.
ALTER TABLE "Kiosk" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
