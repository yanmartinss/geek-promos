import type { Platform, Product } from "../../../generated/prisma/client.js";

export type Offer = Product;

/** O que se sabe da oferta além do produto (calculado no job, a partir do histórico). */
export interface OfferContext {
  /** O preço caiu para o menor dos últimos 90 dias (ver services/offers/price-history.ts). */
  isLowestPrice: boolean;
}

export const NO_CONTEXT: OfferContext = { isLowestPrice: false };

export interface Notifier {
  readonly platform: Platform;
  /** Destino efetivo (chat_id/número) — gravado no histórico de envios. */
  readonly target: string;
  send(offer: Offer, context: OfferContext): Promise<void>;
}
