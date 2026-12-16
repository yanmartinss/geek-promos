import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";
import { loadKeywordSearches } from "../services/niches/niche-repository.js";
import { dispatchOffer } from "../services/offer-dispatcher.js";
import { getPromotionsFromAmazon } from "../services/scraping/amazon.service.js";
import { getPromotionsFromMercadoLivre } from "../services/scraping/mercado-livre.service.js";
import { dedupeByExternalId, type ScrapedOffer } from "../services/scraping/shared.js";

/** Espaçamento entre disparos pra não estourar o rate limit do Telegram (~20 msgs/min por chat). */
const DISPATCH_DELAY_MS = 3000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Roda todas as fontes em paralelo; uma fonte que falha não derruba as outras. */
async function collectOffers(): Promise<ScrapedOffer[]> {
  const searches = await loadKeywordSearches();
  if (searches.length === 0) {
    console.warn("⚠️  Nenhum nicho ativo com palavras-chave — rode `pnpm db:seed` ou ative um nicho.");
    return [];
  }

  const sources: { name: string; run: () => Promise<ScrapedOffer[]> }[] = [
    { name: "Mercado Livre", run: () => getPromotionsFromMercadoLivre(searches) },
  ];
  if (config.amazon) {
    sources.push({ name: "Amazon", run: () => getPromotionsFromAmazon(searches) });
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
    const connectNiches = { connect: nicheSlugs.map((slug) => ({ slug })) };

    const product = await prisma.product.upsert({
      where: {
        store_externalId: { store: promotion.store, externalId: promotion.externalId },
      },
      create: { ...data, niches: connectNiches },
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
        // Acumula nichos: um produto achado por "geek" hoje e por "tech" amanhã fica nos dois.
        niches: connectNiches,
      },
      include: { niches: { select: { id: true } } },
    });

    const sent = await dispatchOffer(product);
    if (sent > 0) await delay(DISPATCH_DELAY_MS);
  }
}
