-- Admin-uploaded suits. A new table only: no existing table or row changes.
CREATE TABLE "SuitAsset" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "imagePath" TEXT NOT NULL,
    "neck" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SuitAsset_pkey" PRIMARY KEY ("id")
);
