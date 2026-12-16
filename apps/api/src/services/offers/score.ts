import type { Store } from "../../../generated/prisma/client.js";

/**
 * Nota de 0 a 100 de uma oferta (portado do `nota-oferta.ts` do pega-oferta). Pura: o job grava em
 * Product.score e cada canal decide o mínimo (Channel.minScore) — ex.: redes sociais só as boas.
 */
export interface ScoreInput {
  title: string;
  store: Store;
  promotionalPrice: number;
  originalPrice: number;
  discountPercent: number;
  coupon?: string | null | undefined;
  imageUrl: string | null;
}

export interface ScorePart {
  name: string;
  points: number;
  max: number;
}

export interface OfferScore {
  score: number;
  /** De onde veio cada ponto, para explicar a nota no log. */
  parts: ScorePart[];
}

const BIG_STORES = new Set<Store>(["AMAZON", "MERCADO_LIVRE"]);
const MEDIUM_STORES = new Set<Store>(["SHOPEE", "ALIEXPRESS"]);

/** 60% ou mais de desconto já vale os 50 pontos. */
const FULL_DISCOUNT = 60;

export function scoreOffer(offer: ScoreInput): OfferScore {
  const discount = Math.max(0, Math.min(Number(offer.discountPercent) || 0, FULL_DISCOUNT));
  const title = offer.title.trim();
  const price = Number(offer.promotionalPrice);
  const original = Number(offer.originalPrice);

  const parts: ScorePart[] = [
    { name: "Desconto", points: Math.round((discount / FULL_DISCOUNT) * 50), max: 50 },
    { name: "Preço antigo confirmado", points: price > 0 && original > price ? 10 : 0, max: 10 },
    { name: "Cupom", points: offer.coupon?.trim() ? 10 : 0, max: 10 },
    { name: "Foto", points: /^https:\/\//i.test(offer.imageUrl ?? "") ? 10 : 0, max: 10 },
    { name: "Loja", points: BIG_STORES.has(offer.store) ? 10 : MEDIUM_STORES.has(offer.store) ? 5 : 0, max: 10 },
    { name: "Título claro", points: title.length >= 15 && title.length <= 140 ? 10 : 0, max: 10 },
  ];

  return { score: Math.min(100, parts.reduce((total, part) => total + part.points, 0)), parts };
}

/** "Desconto 42/50, Cupom 0/10, ..." — só as partes que não deram nota cheia. */
export function explainScore({ parts }: OfferScore): string {
  return parts
    .filter((part) => part.points < part.max)
    .map((part) => `${part.name} ${part.points}/${part.max}`)
    .join(", ");
}
