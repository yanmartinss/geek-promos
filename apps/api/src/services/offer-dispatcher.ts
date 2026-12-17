import type { Channel, Niche, Product } from "../../generated/prisma/client.js";
import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";
import { hasOwnTag } from "./affiliate/tags.js";
import { notifierForChannel, type OfferContext } from "./notifiers/index.js";
import { countSentInLastDay, isOfferAlreadySent, recordSentOffer } from "./offers/offer-repository.js";
import { CATCH_ALL_SLUG } from "./niches/catalog.js";
import { nicheTitleFilterReason, rejectReason, specificChannelOnSamePlatform } from "./routing/channel-filter.js";
import { nextSlot, postDecision, startOfLocalDay } from "./scheduling/post-slots.js";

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

    // Canal com agenda: a oferta espera na fila; em cada horário sai a de maior nota (postScheduledOffers).
    if (channel.postSlots.length > 0) {
      await prisma.queuedOffer.upsert({
        where: { channelId_productId: { channelId: channel.id, productId: product.id } },
        create: { channelId: channel.id, productId: product.id, isLowestPrice: context.isLowestPrice },
        update: { lastSeenAt: new Date(), isLowestPrice: context.isLowestPrice },
      });
      console.log(`🕒 [${channel.name}] Na fila (próximo horário ${nextSlot(channel.postSlots, new Date())}): ${product.title}`);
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

/** Oferta parada na fila há mais que isso (sem reaparecer nas fontes) sai sem ser postada: promoção acaba rápido. */
const QUEUE_MAX_AGE_MS = 4 * 60 * 60 * 1000;
/**
 * Oferta vista há menos que isso conta como "confirmada" (a busca reencontra a cada rodada as que
 * continuam em promoção): o horário posta a de maior nota entre elas e só cai nas mais antigas sem nenhuma.
 */
const QUEUE_FRESH_MS = 90 * 60 * 1000;
/** Quantas da fila (das de maior nota) olhar por horário até achar uma que ainda vale. */
const QUEUE_CANDIDATES = 25;

/**
 * Chamado a cada minuto: para cada canal com agenda que deve postar agora (horário chegou, ou está
 * recuperando posts atrasados num pico — ver postDecision), posta a oferta de maior nota da fila.
 * O teto do dia é o número de horários (o dailyLimit não vale para canal com agenda).
 */
export async function postScheduledOffers(now = new Date()): Promise<number> {
  await prisma.queuedOffer.deleteMany({ where: { lastSeenAt: { lt: new Date(now.getTime() - QUEUE_MAX_AGE_MS) } } });

  const channels = await prisma.channel.findMany({ where: { active: true, postSlots: { isEmpty: false } } });
  let posted = 0;

  for (const channel of channels) {
    const [postsToday, lastPost] = await Promise.all([
      prisma.sentOffer.count({ where: { channelId: channel.id, sentAt: { gte: startOfLocalDay(now) } } }),
      prisma.sentOffer.findFirst({ where: { channelId: channel.id }, orderBy: { sentAt: "desc" }, select: { sentAt: true } }),
    ]);
    const decision = postDecision({ slots: channel.postSlots, now, postsToday, lastPostAt: lastPost?.sentAt ?? null });
    if (!decision) continue;

    const notifier = notifierForChannel(channel);
    if (!notifier) continue;

    const freshSince = new Date(now.getTime() - QUEUE_FRESH_MS);
    const candidates = (lastSeenAt: { gte: Date } | { lt: Date }) =>
      prisma.queuedOffer.findMany({
        where: { channelId: channel.id, lastSeenAt },
        orderBy: [{ product: { score: "desc" } }, { lastSeenAt: "desc" }],
        take: QUEUE_CANDIDATES,
        include: { product: true },
      });
    const [fresh, older] = await Promise.all([candidates({ gte: freshSince }), candidates({ lt: freshSince })]);
    const queue = [...fresh, ...older];

    for (const item of queue) {
      const { product } = item;
      const context: OfferContext = { isLowestPrice: item.isLowestPrice };
      // A oferta pode ter mudado desde que entrou na fila (preço, nota) ou já ter saído por outro caminho.
      const stale =
        !hasOwnTag(product.affiliateUrl, config.affiliate) ||
        rejectReason(product, channel, context) !== null ||
        (await isOfferAlreadySent(product.id, channel.id, config.offer.dedupDays));
      await prisma.queuedOffer.delete({ where: { id: item.id } });
      if (stale) continue;

      try {
        await notifier.send(product, context);
        await recordSentOffer(product.id, channel.id, notifier.platform, notifier.target);
        posted++;
        const left = await prisma.queuedOffer.count({ where: { channelId: channel.id } });
        console.log(`✅ [${channel.name}] ${decision === "slot" ? "Postada no horário" : "Post atrasado recuperado"} (nota ${product.score}, ${left} na fila): ${product.title}`);
      } catch (error) {
        // Sem post registrado, o próximo minuto tenta a próxima da fila (dentro da tolerância do horário).
        console.error(`❌ [${channel.name}] Falha ao postar ${product.title}:`, error);
        await recordFailure(product.id, channel, error);
      }
      break;
    }
  }

  return posted;
}
