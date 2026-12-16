import type { AffiliateLinkResult } from "../affiliate/index.js";
import { computeDiscountPercent, type ScrapedOffer } from "../scraping/shared.js";
import type { RawOffer } from "./types.js";

/** Até quantos links de um mesmo post tentar (cada um pode custar vários pulos de rede). */
const MAX_URLS_PER_OFFER = 3;

export type NormalizedOffer = Omit<ScrapedOffer, "source" | "nicheSlugs">;

export interface NormalizeDeps {
  toAffiliateLink: (url: string) => Promise<AffiliateLinkResult>;
  /** Foto da página do produto (og:image), ou null. */
  findProductImage: (productUrl: string) => Promise<string | null>;
  minDiscountPercent: number;
}

/**
 * Oferta bruta da fonte → oferta pronta para o banco, com o link com a SUA tag.
 * Filtros baratos (preço, desconto) rodam antes de qualquer acesso à rede.
 */
export async function normalizeOffer(
  raw: RawOffer,
  deps: NormalizeDeps,
): Promise<{ ok: true; offer: NormalizedOffer } | { ok: false; reason: string }> {
  if (!raw.title) return { ok: false, reason: "Sem título" };
  if (raw.price <= 0) return { ok: false, reason: "Sem preço" };

  const originalPrice = raw.oldPrice ?? raw.price;
  const discountPercent = computeDiscountPercent(originalPrice, raw.price);
  if (discountPercent < deps.minDiscountPercent) {
    return { ok: false, reason: `Desconto ${discountPercent}% (mínimo ${deps.minDiscountPercent}%)` };
  }

  let lastReason = "Sem link";
  let link: Extract<AffiliateLinkResult, { ok: true }> | null = null;
  for (const url of raw.urls.slice(0, MAX_URLS_PER_OFFER)) {
    const result = await deps.toAffiliateLink(url);
    if (result.ok) {
      link = result;
      break;
    }
    lastReason = result.reason;
  }
  if (!link) return { ok: false, reason: lastReason };

  const imageUrl = raw.imageUrl ?? (await deps.findProductImage(link.productUrl)) ?? raw.fallbackImageUrl ?? null;
  if (!imageUrl) return { ok: false, reason: "Sem imagem do produto" };

  return {
    ok: true,
    offer: {
      externalId: link.externalId,
      store: link.store,
      title: raw.title,
      originalPrice,
      promotionalPrice: raw.price,
      discountPercent,
      imageUrl,
      affiliateUrl: link.affiliateUrl,
      ...(raw.coupon ? { coupon: raw.coupon } : {}),
    },
  };
}
