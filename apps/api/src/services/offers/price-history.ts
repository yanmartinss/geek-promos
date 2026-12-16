import { prisma } from "../../lib/prisma.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Janela do selo "menor preço". */
export const LOWEST_PRICE_WINDOW_DAYS = 90;
/** Antes disso o histórico é curto demais para afirmar "menor preço" sem enganar ninguém. */
export const MIN_TRACKED_DAYS = 7;

/**
 * O preço atual é o menor da janela E o preço de fato caiu? Exige acompanhar o produto há
 * MIN_TRACKED_DAYS — preço que nunca mudou não ganha selo. Pura, para testar sem banco.
 */
export function isLowestPrice(currentPrice: number, windowPrices: number[], trackedSince: Date, now = new Date()): boolean {
  if (currentPrice <= 0 || windowPrices.length === 0) return false;
  if (now.getTime() - trackedSince.getTime() < MIN_TRACKED_DAYS * DAY_MS) return false;
  return currentPrice <= Math.min(...windowPrices) && currentPrice < Math.max(...windowPrices);
}

/** Grava o preço só quando mudou desde o último registro (ou é o primeiro). */
export async function recordPrice(productId: string, price: number): Promise<void> {
  const last = await prisma.priceHistory.findFirst({ where: { productId }, orderBy: { recordedAt: "desc" } });
  if (last && Number(last.price) === price) return;
  await prisma.priceHistory.create({ data: { productId, price } });
}

/** Consulta o histórico e aplica isLowestPrice para o produto. */
export async function checkLowestPrice(productId: string, currentPrice: number): Promise<boolean> {
  const since = new Date(Date.now() - LOWEST_PRICE_WINDOW_DAYS * DAY_MS);
  const [first, window] = await Promise.all([
    prisma.priceHistory.findFirst({ where: { productId }, orderBy: { recordedAt: "asc" }, select: { recordedAt: true } }),
    prisma.priceHistory.findMany({ where: { productId, recordedAt: { gte: since } }, select: { price: true } }),
  ]);
  if (!first) return false;
  return isLowestPrice(currentPrice, window.map((row) => Number(row.price)), first.recordedAt);
}
