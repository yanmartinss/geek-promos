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
