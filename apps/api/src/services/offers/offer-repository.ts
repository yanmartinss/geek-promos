import type { Platform } from "../../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Dedup por (produto, canal): a mesma oferta pode ir para vários canais, mas só uma vez em cada. */
export async function isOfferAlreadySent(productId: string, channelId: string, days: number): Promise<boolean> {
  const since = new Date(Date.now() - days * DAY_MS);

  const sentCount = await prisma.sentOffer.count({
    where: { productId, channelId, sentAt: { gte: since } },
  });

  return sentCount > 0;
}

/** Envios do canal nas últimas 24h — base do `dailyLimit`. */
export async function countSentInLastDay(channelId: string): Promise<number> {
  return prisma.sentOffer.count({
    where: { channelId, sentAt: { gte: new Date(Date.now() - DAY_MS) } },
  });
}

export async function recordSentOffer(productId: string, channelId: string, platform: Platform, target: string) {
  return prisma.sentOffer.create({
    data: { productId, channelId, platform, target },
  });
}
