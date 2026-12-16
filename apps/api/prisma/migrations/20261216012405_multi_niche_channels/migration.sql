-- AlterEnum (plataformas publicadas via Buffer)
ALTER TYPE "Platform" ADD VALUE IF NOT EXISTS 'X';
ALTER TYPE "Platform" ADD VALUE IF NOT EXISTS 'THREADS';
ALTER TYPE "Platform" ADD VALUE IF NOT EXISTS 'BLUESKY';
ALTER TYPE "Platform" ADD VALUE IF NOT EXISTS 'INSTAGRAM';

-- AlterTable
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'legacy';

-- AlterTable: a antiga coluna "channelId" guardava o chat_id/número de destino — vira "target"
-- (preservando o histórico) e "channelId" passa a ser FK opcional para "channels".
-- O seed (pnpm db:seed) associa os envios antigos aos canais criados a partir do .env.
ALTER TABLE "sent_offers" RENAME COLUMN "channelId" TO "target";
ALTER TABLE "sent_offers" ADD COLUMN "channelId" TEXT;

-- CreateTable
CREATE TABLE "niches" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keywords" TEXT[],
    "titleFilter" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "niches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "channels" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "target" TEXT NOT NULL,
    "telegramBotToken" TEXT,
    "evolutionInstance" TEXT,
    "minDiscount" INTEGER NOT NULL DEFAULT 0,
    "priceMin" DECIMAL(10,2),
    "priceMax" DECIMAL(10,2),
    "stores" "Store"[],
    "dailyLimit" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_NicheToProduct" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_NicheToProduct_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_ChannelToNiche" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ChannelToNiche_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "niches_slug_key" ON "niches"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "channels_platform_target_key" ON "channels"("platform", "target");

-- CreateIndex
CREATE INDEX "_NicheToProduct_B_index" ON "_NicheToProduct"("B");

-- CreateIndex
CREATE INDEX "_ChannelToNiche_B_index" ON "_ChannelToNiche"("B");

-- CreateIndex
CREATE INDEX "sent_offers_productId_channelId_sentAt_idx" ON "sent_offers"("productId", "channelId", "sentAt");

-- CreateIndex
CREATE INDEX "sent_offers_channelId_sentAt_idx" ON "sent_offers"("channelId", "sentAt");

-- AddForeignKey
ALTER TABLE "sent_offers" ADD CONSTRAINT "sent_offers_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "channels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_NicheToProduct" ADD CONSTRAINT "_NicheToProduct_A_fkey" FOREIGN KEY ("A") REFERENCES "niches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_NicheToProduct" ADD CONSTRAINT "_NicheToProduct_B_fkey" FOREIGN KEY ("B") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ChannelToNiche" ADD CONSTRAINT "_ChannelToNiche_A_fkey" FOREIGN KEY ("A") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ChannelToNiche" ADD CONSTRAINT "_ChannelToNiche_B_fkey" FOREIGN KEY ("B") REFERENCES "niches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
