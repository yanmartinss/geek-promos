-- AlterTable
ALTER TABLE "channels" ADD COLUMN     "postSlots" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "queued_offers" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "isLowestPrice" BOOLEAN NOT NULL DEFAULT false,
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "queued_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "queued_offers_channelId_lastSeenAt_idx" ON "queued_offers"("channelId", "lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "queued_offers_channelId_productId_key" ON "queued_offers"("channelId", "productId");

-- AddForeignKey
ALTER TABLE "queued_offers" ADD CONSTRAINT "queued_offers_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queued_offers" ADD CONSTRAINT "queued_offers_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
