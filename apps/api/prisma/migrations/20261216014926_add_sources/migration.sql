-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('PROMOBIT', 'PECHINCHOU', 'TELEGRAM');

-- CreateTable
CREATE TABLE "sources" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "SourceType" NOT NULL,
    "url" TEXT NOT NULL,
    "nicheId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastPostId" INTEGER,
    "lastRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sources_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sources_type_url_key" ON "sources"("type", "url");

-- AddForeignKey
ALTER TABLE "sources" ADD CONSTRAINT "sources_nicheId_fkey" FOREIGN KEY ("nicheId") REFERENCES "niches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
