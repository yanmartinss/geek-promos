import type { Channel, Niche, Product } from "../../generated/prisma/client.js";
import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";
import { hasOwnTag } from "./affiliate/tags.js";
import { notifierForChannel, type OfferContext } from "./notifiers/index.js";
import { countSentInLastDay, isOfferAlreadySent, recordSentOffer } from "./offers/offer-repository.js";
import { rejectReason } from "./routing/channel-filter.js";

export type ProductWithNiches = Product & { niches: Pick<Niche, "id">[] };

/** Canais ativos ligados a pelo menos um dos nichos da oferta. */
async function channelsForNiches(nicheIds: string[]): Promise<Channel[]> {
  if (nicheIds.length === 0) return [];

  return prisma.channel.findMany({
    where: { active: true, niches: { some: { id: { in: nicheIds }, active: true } } },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Envia a oferta para cada canal dos seus nichos que aceitar a oferta (regras, dedup e limite diário).
 * Devolve quantos envios foram feitos, pra quem chama decidir se espera antes da próxima oferta.
 */
export async function dispatchOffer(product: ProductWithNiches, context: OfferContext): Promise<number> {
  // Última trava: link sem a SUA tag de afiliado nunca é enviado, venha de onde vier.
  if (!hasOwnTag(product.affiliateUrl, config.affiliate)) {
    console.warn(`🚫 Link sem a sua tag de afiliado, não enviado: ${product.title} (${product.affiliateUrl.slice(0, 80)})`);
    return 0;
  }

  const channels = await channelsForNiches(product.niches.map((niche) => niche.id));

  if (channels.length === 0) {
    console.log(`⏭️  Nenhum canal ativo para os nichos da oferta: ${product.title}`);
    return 0;
  }

  let sent = 0;

  for (const channel of channels) {
    const reason = rejectReason(product, channel, context);
    if (reason) {
      console.log(`🚫 [${channel.name}] ${product.title} — ${reason}`);
      continue;
    }

    if (await isOfferAlreadySent(product.id, channel.id, config.offer.dedupDays)) {
      console.log(`⏭️  [${channel.name}] Oferta já enviada: ${product.title}`);
      continue;
    }

    if (channel.dailyLimit !== null && (await countSentInLastDay(channel.id)) >= channel.dailyLimit) {
      console.log(`⏸️  [${channel.name}] Limite diário de ${channel.dailyLimit} envios atingido.`);
      continue;
    }

    const notifier = notifierForChannel(channel);
    if (!notifier) continue;

    try {
      await notifier.send(product, context);
      await recordSentOffer(product.id, channel.id, notifier.platform, notifier.target);
      sent++;
      console.log(`✅ [${channel.name}] Oferta enviada: ${product.title}`);
    } catch (error) {
      console.error(`❌ [${channel.name}] Falha ao enviar oferta ${product.title}:`, error);
    }
  }

  return sent;
}
