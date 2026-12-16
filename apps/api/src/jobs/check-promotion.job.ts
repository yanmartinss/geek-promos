import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";
import { buildKeywordSearches, loadActiveNiches } from "../services/niches/niche-repository.js";
import { dispatchOffer } from "../services/offer-dispatcher.js";
import { checkLowestPrice, recordPrice } from "../services/offers/price-history.js";
import { scoreOffer } from "../services/offers/score.js";
import { getPromotionsFromAmazon } from "../services/scraping/amazon.service.js";
import { getPromotionsFromMercadoLivre } from "../services/scraping/mercado-livre.service.js";
import { dedupeByExternalId, type ScrapedOffer } from "../services/scraping/shared.js";
import { collectFromSources } from "../services/sources/index.js";

/** Espaçamento entre disparos pra não estourar o rate limit do Telegram (~20 msgs/min por chat). */
const DISPATCH_DELAY_MS = 3000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Roda tudo em paralelo — scrapers de busca (ML/Amazon, pelas palavras-chave dos nichos) e fontes
 * externas (Promobit, Pechinchou, canais do Telegram). Uma fonte que falha não derruba as outras.
 */
async function collectOffers(): Promise<ScrapedOffer[]> {
  const niches = await loadActiveNiches();
  if (niches.length === 0) {
    console.warn("⚠️  Nenhum nicho ativo — rode `pnpm db:seed` ou ative um nicho.");
    return [];
  }

  const sources: { name: string; run: () => Promise<ScrapedOffer[]> }[] = [
    { name: "Fontes externas", run: () => collectFromSources(niches) },
  ];

  const searches = buildKeywordSearches(niches);
  if (searches.length > 0) {
    sources.push({ name: "Mercado Livre", run: () => getPromotionsFromMercadoLivre(searches) });
    if (config.amazon) {
      sources.push({ name: "Amazon", run: () => getPromotionsFromAmazon(searches) });
    }
  }

  const results = await Promise.allSettled(sources.map((source) => source.run()));
  const offers: ScrapedOffer[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      offers.push(...result.value);
    } else {
      console.error(`❌ Fonte ${sources[index]!.name} falhou:`, result.reason);
    }
  });

  return dedupeByExternalId(offers);
}

export async function checkPromotionsJob() {
  const promotions = await collectOffers();

  for (const promotion of promotions) {
    const { nicheSlugs, ...data } = promotion;
    const { score } = scoreOffer(promotion);
    const connectNiches = { connect: nicheSlugs.map((slug) => ({ slug })) };

    const product = await prisma.product.upsert({
      where: {
        store_externalId: { store: promotion.store, externalId: promotion.externalId },
      },
      create: { ...data, score, niches: connectNiches },
      update: {
        title: data.title,
        originalPrice: data.originalPrice,
        promotionalPrice: data.promotionalPrice,
        discountPercent: data.discountPercent,
        imageUrl: data.imageUrl,
        affiliateUrl: data.affiliateUrl,
        coupon: data.coupon ?? null,
        paymentMethod: data.paymentMethod ?? null,
        isInternational: data.isInternational ?? false,
        score,
        // Acumula nichos: um produto achado por "geek" hoje e por "tech" amanhã fica nos dois.
        niches: connectNiches,
      },
      include: { niches: { select: { id: true } } },
    });

    await recordPrice(product.id, data.promotionalPrice);
    const isLowestPrice = await checkLowestPrice(product.id, data.promotionalPrice);

    const sent = await dispatchOffer(product, { isLowestPrice });
    if (sent > 0) await delay(DISPATCH_DELAY_MS);
  }
}
