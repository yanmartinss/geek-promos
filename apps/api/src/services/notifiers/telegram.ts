import { Telegraf } from "telegraf";

import { formatTelegramCaption, needsLinkButton } from "./format.js";
import type { Notifier, Offer, OfferContext } from "./types.js";

/** Um cliente por token: canais diferentes podem usar bots diferentes (um por nicho, por exemplo). */
const bots = new Map<string, Telegraf>();

function botFor(token: string): Telegraf {
  let bot = bots.get(token);
  if (!bot) {
    bot = new Telegraf(token);
    bots.set(token, bot);
  }
  return bot;
}

export class TelegramNotifier implements Notifier {
  readonly platform = "TELEGRAM" as const;

  constructor(
    readonly target: string,
    private readonly botToken: string,
  ) {}

  async send(offer: Offer, context: OfferContext): Promise<void> {
    if (!offer.imageUrl) {
      throw new Error("Produto sem imagem para envio no Telegram");
    }

    await botFor(this.botToken).telegram.sendPhoto(this.target, offer.imageUrl, {
      caption: formatTelegramCaption(offer, context),
      ...(needsLinkButton(offer)
        ? { reply_markup: { inline_keyboard: [[{ text: "🔗 Ver oferta", url: offer.affiliateUrl }]] } }
        : {}),
    });
  }
}
