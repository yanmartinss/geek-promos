import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";
import type { Niche } from "../../generated/prisma/client.js";
import { buildKeywordSearches, loadActiveNiches, withTitleNiches } from "../services/niches/niche-repository.js";
import { dispatchOffer } from "../services/offer-dispatcher.js";
import { checkLowestPrice, recordPrice } from "../services/offers/price-history.js";
import { scoreOffer } from "../services/offers/score.js";
import { getPromotionsFromAmazon } from "../services/scraping/amazon.service.js";
import { getPromotionsFromMercadoLivre } from "../services/scraping/mercado-livre.service.js";
import type { ScrapedOffer } from "../services/scraping/shared.js";
import { collectFromSources } from "../services/sources/index.js";

/** Espaçamento entre disparos pra não estourar o rate limit do Telegram (~20 msgs/min por chat). */
const DISPATCH_DELAY_MS = 3000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface RoundStats {
  offers: number;
  sent: number;
  /** Ofertas guardadas cujos nichos não têm canal, por nicho — viram uma linha de resumo. */
  withoutChannel: Map<string, number>;
}

async function processOffer(promotion: ScrapedOffer, niches: Niche[], stats: RoundStats): Promise<void> {
  const { nicheSlugs: foundBy, ...data } = promotion;
  // Além de quem achou, todo nicho cujo filtro casa com o título (ex.: o "geral", que pega tudo)
  const nicheSlugs = withTitleNiches(foundBy, promotion.title, niches);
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
    include: { niches: { select: { id: true, slug: true } } },
  });

  await recordPrice(product.id, data.promotionalPrice);
  const isLowestPrice = await checkLowestPrice(product.id, data.promotionalPrice);

  const result = await dispatchOffer(product, { isLowestPrice });
  stats.offers++;
  stats.sent += result.sent;
  if (result.channels === 0) {
    for (const niche of product.niches) stats.withoutChannel.set(niche.slug, (stats.withoutChannel.get(niche.slug) ?? 0) + 1);
  }
  if (result.sent > 0) await delay(DISPATCH_DELAY_MS);
}

/**
 * Roda os coletores em paralelo — scrapers de busca (ML/Amazon, pelas palavras-chave dos nichos) e
 * fontes externas (Promobit, Pechinchou, Telegram) — e processa o resultado de cada um assim que
 * ele termina: as fontes rápidas não esperam o scraper do ML (que pode pausar 5 min num bloqueio).
 * O processamento é em fila, uma oferta por vez, para o dedup e o espaçamento dos envios valerem.
 * Um coletor que falha não derruba os outros.
 */
export async function checkPromotionsJob() {
  const niches = await loadActiveNiches();
  if (niches.length === 0) {
    console.warn("⚠️  Nenhum nicho ativo — rode `pnpm db:seed` ou ative um nicho.");
    return;
  }

  const collectors: { name: string; run: () => Promise<ScrapedOffer[]> }[] = [
    { name: "Fontes externas", run: () => collectFromSources(niches) },
  ];
  const searches = buildKeywordSearches(niches);
  if (searches.length > 0) {
    collectors.push({ name: "Mercado Livre", run: () => getPromotionsFromMercadoLivre(searches) });
    if (config.amazon) collectors.push({ name: "Amazon", run: () => getPromotionsFromAmazon(searches) });
  }

  const stats: RoundStats = { offers: 0, sent: 0, withoutChannel: new Map() };
  const run = await prisma.jobRun.create({ data: {} });
  let queue: Promise<void> = Promise.resolve();

  await Promise.all(
    collectors.map(async (collector) => {
      let offers: ScrapedOffer[];
      try {
        offers = await collector.run();
      } catch (error) {
        console.error(`❌ Fonte ${collector.name} falhou:`, error);
        return;
      }
      const batch = offers;
      queue = queue.then(async () => {
        for (const offer of batch) {
          try {
            await processOffer(offer, niches, stats);
          } catch (error) {
            console.error(`❌ Falha ao processar "${offer.title}":`, error);
          }
        }
      });
      await queue;
    }),
  );

  await prisma.jobRun.update({
    where: { id: run.id },
    data: {
      finishedAt: new Date(),
      offers: stats.offers,
      sent: stats.sent,
      idle: Object.fromEntries(stats.withoutChannel),
    },
  });

  const idle = [...stats.withoutChannel.entries()].map(([slug, count]) => `${slug} ${count}`).join(", ");
  console.log(
    `📊 Rodada: ${stats.offers} oferta(s) processada(s), ${stats.sent} envio(s)` +
      (idle ? ` — guardadas sem canal (crie um com \`pnpm channels add\`): ${idle}` : ""),
  );
}
