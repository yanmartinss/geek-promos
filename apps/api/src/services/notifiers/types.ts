import type { Platform, Product } from "../../../generated/prisma/client.js";

export type Offer = Product;

export interface Notifier {
  readonly platform: Platform;
  /** Destino efetivo (chat_id/número) — gravado no histórico de envios. */
  readonly target: string;
  send(offer: Offer): Promise<void>;
}
