import { Telegraf } from "telegraf";

import { safeFetch } from "../affiliate/safe-fetch.js";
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

/** Limite do Telegram para foto enviada como arquivo. */
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const DOWNLOAD_TIMEOUT_MS = 15_000;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * Erros em que o Telegram não conseguiu buscar a foto pela URL (CDN da loja bloqueou o servidor
 * dele, formato não aceito...). Aí vale baixar a imagem por aqui e mandar o arquivo.
 */
export function isPhotoUrlError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /failed to get HTTP URL content|wrong type of the web page content|wrong file identifier\/HTTP URL specified|IMAGE_PROCESS_FAILED|PHOTO_INVALID_DIMENSIONS/i.test(
    message,
  );
}

/** Baixa a imagem do produto (só endereços públicos, seguindo redirecionamentos). */
export async function downloadImage(url: string, fetcher: typeof safeFetch = safeFetch): Promise<Buffer> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetcher(current, {
      headers: { "User-Agent": BROWSER_UA, Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" },
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      current = new URL(location, current).toString();
      continue;
    }
    if (!response.ok) throw new Error(`Imagem respondeu HTTP ${response.status}`);
    const type = response.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) throw new Error(`URL da imagem não é imagem (${type || "sem content-type"})`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0) throw new Error("Imagem vazia");
    if (bytes.length > MAX_PHOTO_BYTES) throw new Error("Imagem maior que 10 MB");
    return bytes;
  }
  throw new Error("Redirecionamentos demais ao baixar a imagem");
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

    const telegram = botFor(this.botToken).telegram;
    const caption = formatTelegramCaption(offer, context);
    const extra = needsLinkButton(offer)
      ? { reply_markup: { inline_keyboard: [[{ text: "🔗 Ver oferta", url: offer.affiliateUrl }]] } }
      : {};

    try {
      await telegram.sendPhoto(this.target, offer.imageUrl, { caption, ...extra });
      return;
    } catch (error) {
      if (!isPhotoUrlError(error)) throw error;
      console.warn(`⚠️ Telegram não baixou a foto (${offer.imageUrl}); baixando por aqui`);
    }

    let photo: Buffer | null = null;
    try {
      photo = await downloadImage(offer.imageUrl);
    } catch (error) {
      console.warn(`⚠️ Não deu para baixar a foto (${error instanceof Error ? error.message : error}); enviando só o texto`);
    }

    if (photo) {
      try {
        await telegram.sendPhoto(this.target, { source: photo, filename: "oferta.jpg" }, { caption, ...extra });
        return;
      } catch (error) {
        if (!isPhotoUrlError(error)) throw error;
        console.warn("⚠️ Telegram recusou a foto baixada; enviando só o texto");
      }
    }

    await telegram.sendMessage(this.target, caption, extra);
  }
}
