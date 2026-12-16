import { compileTitleFilter, stripAccents } from "../scraping/shared.js";
import type { Channel, Product } from "../../../generated/prisma/client.js";

export type ChannelRules = Pick<Channel, "minDiscount" | "minScore" | "onlyLowestPrice" | "priceMin" | "priceMax" | "stores">;
export type FilterableProduct = Pick<Product, "store" | "discountPercent" | "promotionalPrice" | "score">;

export interface FilterContext {
  isLowestPrice: boolean;
}

function formatBrl(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/**
 * Regras próprias de cada canal (inspirado no `motivoDescarte` do pega-oferta).
 * Devolve o motivo do descarte, ou null se a oferta pode ir para o canal.
 */
export function rejectReason(product: FilterableProduct, channel: ChannelRules, context: FilterContext): string | null {
  if (channel.stores.length > 0 && !channel.stores.includes(product.store)) {
    return `Loja ${product.store} não aceita no canal`;
  }

  const discount = Number(product.discountPercent);
  if (discount < channel.minDiscount) {
    return `Desconto ${Math.round(discount)}% (mínimo ${channel.minDiscount}%)`;
  }

  if (product.score < channel.minScore) {
    return `Nota ${product.score} (mínimo ${channel.minScore})`;
  }

  if (channel.onlyLowestPrice && !context.isLowestPrice) {
    return "Não é o menor preço dos últimos 90 dias";
  }

  const price = Number(product.promotionalPrice);
  if (channel.priceMin !== null && price < Number(channel.priceMin)) {
    return `Abaixo de ${formatBrl(Number(channel.priceMin))}`;
  }
  if (channel.priceMax !== null && price > Number(channel.priceMax)) {
    return `Acima de ${formatBrl(Number(channel.priceMax))}`;
  }

  return null;
}

const SOCIAL_PLATFORMS: Channel["platform"][] = ["X", "THREADS", "BLUESKY", "INSTAGRAM"];

type ChannelWithNicheSlugs = Pick<Channel, "id" | "name" | "platform"> & { niches: { slug: string }[] };

/**
 * Nas redes sociais o X/Threads não deixa postar o mesmo conteúdo em várias contas suas: um canal
 * só do nicho "geral" cede a oferta quando outro canal da mesma rede, de um nicho específico, também
 * vai recebê-la (ex.: X Achadinhos cede ao X Tech). Devolve o nome desse canal, ou null.
 * No Telegram/WhatsApp repetir entre canais não tem problema, então não se aplica.
 */
export function specificChannelOnSamePlatform(
  channel: ChannelWithNicheSlugs,
  candidates: ChannelWithNicheSlugs[],
  catchAllSlug: string,
): string | null {
  if (!SOCIAL_PLATFORMS.includes(channel.platform)) return null;
  const isCatchAllOnly = (c: ChannelWithNicheSlugs) => c.niches.length > 0 && c.niches.every((n) => n.slug === catchAllSlug);
  if (!isCatchAllOnly(channel)) return null;

  const specific = candidates.find((c) => c.id !== channel.id && c.platform === channel.platform && !isCatchAllOnly(c));
  return specific?.name ?? null;
}

/**
 * Filtro de título por nicho, próprio do canal (`Channel.nicheTitleFilters`, ex.: { games: "..." }).
 * Olha os nichos que a oferta tem em comum com o canal: se algum deles não tem filtro no canal, a
 * oferta passa (ex.: um SSD do nicho tech no Tech Promos); se todos têm, o título precisa casar
 * com pelo menos um (ex.: do nicho games, só consoles e controles).
 */
export function nicheTitleFilterReason(
  title: string,
  productNiches: string[],
  channelNiches: string[],
  filters: unknown,
): string | null {
  if (!filters || typeof filters !== "object") return null;
  const byNiche = filters as Record<string, unknown>;

  const shared = productNiches.filter((slug) => channelNiches.includes(slug));
  if (shared.length === 0 || shared.some((slug) => typeof byNiche[slug] !== "string")) return null;

  const plainTitle = stripAccents(title);
  const matches = shared.some((slug) => {
    try {
      return compileTitleFilter(byNiche[slug] as string).test(plainTitle);
    } catch {
      return false;
    }
  });
  return matches ? null : `Fora do filtro do canal para ${shared.join(", ")}`;
}
