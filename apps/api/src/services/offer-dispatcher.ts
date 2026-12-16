import type { Channel, Niche, Product } from "../../generated/prisma/client.js";
import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";
import { hasOwnTag } from "./affiliate/tags.js";
import { notifierForChannel, type OfferContext } from "./notifiers/index.js";
import { countSentInLastDay, isOfferAlreadySent, recordSentOffer } from "./offers/offer-repository.js";
import { CATCH_ALL_SLUG } from "./niches/catalog.js";
import { nicheTitleFilterReason, rejectReason, specificChannelOnSamePlatform } from "./routing/channel-filter.js";

/** Guarda a falha para o painel — nunca derruba o envio se o próprio registro falhar. */
async function recordFailure(productId: string, channel: Pick<Channel, "id" | "name">, error: unknown): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  try {
    await prisma.dispatchFailure.create({
      data: { productId, channelId: channel.id, channelName: channel.name, error: message.slice(0, 500) },
    });
  } catch (dbError) {
    console.error("❌ Falha ao registrar erro de envio:", dbError);
  }
}

export type ProductWithNiches = Product & { niches: Pick<Niche, "id" | "slug">[] };

/** Canais ativos ligados a pelo menos um dos nichos da oferta. */
type ChannelWithNiches = Channel & { niches: { slug: string }[] };

async function channelsForNiches(nicheIds: string[]): Promise<ChannelWithNiches[]> {
  if (nicheIds.length === 0) return [];

  return prisma.channel.findMany({
    where: { active: true, niches: { some: { id: { in: nicheIds }, active: true } } },
    include: { niches: { select: { slug: true } } },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Envia a oferta para cada canal dos seus nichos que aceitar a oferta (regras, dedup e limite diário).
 * Devolve quantos canais a oferta alcançou e quantos envios foram feitos (quem chama espera antes
 * da próxima oferta se enviou algo, e resume no log as ofertas que ficaram sem canal).
 */
export interface DispatchResult {
  channels: number;
  sent: number;
}

export async function dispatchOffer(product: ProductWithNiches, context: OfferContext): Promise<DispatchResult> {
  // Última trava: link sem a SUA tag de afiliado nunca é enviado, venha de onde vier.
  if (!hasOwnTag(product.affiliateUrl, config.affiliate)) {
    console.warn(`🚫 Link sem a sua tag de afiliado, não enviado: ${product.title} (${product.affiliateUrl.slice(0, 80)})`);
    return { channels: 0, sent: 0 };
  }

  const channels = await channelsForNiches(product.niches.map((niche) => niche.id));

  // Nicho sem canal: a oferta só fica guardada (histórico de preço) — o job resume isso no fim da rodada.
  if (channels.length === 0) return { channels: 0, sent: 0 };

  let sent = 0;

  for (const channel of channels) {
    const specific = specificChannelOnSamePlatform(channel, channels, CATCH_ALL_SLUG);
    const reason = specific
      ? `Vai pelo canal do nicho: ${specific}`
      : (nicheTitleFilterReason(
          product.title,
          product.niches.map((niche) => niche.slug),
          channel.niches.map((niche) => niche.slug),
          channel.nicheTitleFilters,
        ) ?? rejectReason(product, channel, context));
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
    if (!notifier) {
      await recordFailure(product.id, channel, "Canal sem configuração de envio (token/chave ausente ou rede sem suporte)");
      continue;
    }

    try {
      await notifier.send(product, context);
      await recordSentOffer(product.id, channel.id, notifier.platform, notifier.target);
      sent++;
      console.log(`✅ [${channel.name}] Oferta enviada: ${product.title}`);
    } catch (error) {
      console.error(`❌ [${channel.name}] Falha ao enviar oferta ${product.title}:`, error);
      await recordFailure(product.id, channel, error);
    }
  }

  return { channels: channels.length, sent };
}
