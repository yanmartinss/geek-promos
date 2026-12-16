import type { Source } from "../../../generated/prisma/client.js";
import { openPage } from "../affiliate/resolve-url.js";
import { computeDiscountPercent, delay } from "../scraping/shared.js";
import { parsePechinchouPromos, parsePromobitOffers, parsePromobitRedirect } from "./aggregators.js";
import { telegramChannelFrom, telegramPreviewUrl, parsePreviewPosts } from "./telegram-preview.js";
import { extractCoupon, extractTitle, extractUrls, parsePrices } from "./text-parsing.js";
import type { RawOffer } from "./types.js";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const PAGE_TIMEOUT_MS = 12_000;

/** Lê uma página de fonte (URL cadastrada por você no banco, não vinda de terceiros). */
async function fetchText(url: string): Promise<{ status: number; text: string }> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml", "Accept-Language": "pt-BR,pt;q=0.9" },
  });
  return { status: response.status, text: await response.text() };
}

export class SourceError extends Error {}

export interface CollectResult {
  offers: RawOffer[];
  /** Telegram: novo cursor (último post lido). */
  lastPostId?: number;
  /** Fonte parou no meio (ex.: Promobit limitou) — o resto entra na próxima rodada. */
  warning?: string;
}

export interface CollectOptions {
  /** Itens já vistos (com ou sem sucesso) não são reprocessados nesta janela. */
  isSeen: (sourceKey: string) => boolean;
  /** Abaixo disso nem vale gastar uma consulta de link. */
  minDiscountPercent: number;
}

// ---------- Promobit ----------

/**
 * O Promobit bloqueia (HTTP 429) o IP que abre muitos links /Redirect/to seguidos — e insistir
 * mantém o bloqueio. Então: uma consulta por vez com 3 s de pausa, no máximo 10 por rodada (somando
 * todas as páginas), e depois de um bloqueio o Promobit inteiro fica 2 h sem ser acessado.
 */
const PROMOBIT_LOOKUP_PAUSE_MS = 3000;
export const PROMOBIT_BLOCK_COOLDOWN_MS = 2 * 60 * 60_000;
export const PROMOBIT_LOOKUPS_PER_ROUND = 10;
let promobitBlockedUntil = 0;
let promobitLookupsLeft = PROMOBIT_LOOKUPS_PER_ROUND;

/** Chamado no começo de cada rodada: renova a cota de consultas ao Promobit. */
export function startPromobitRound(): void {
  promobitLookupsLeft = PROMOBIT_LOOKUPS_PER_ROUND;
}

function promobitPausedMessage(): string {
  const until = new Date(promobitBlockedUntil).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return `Promobit em pausa por bloqueio até ${until}`;
}

async function promobitStoreLink(offerId: number): Promise<string | null | "blocked"> {
  if (Date.now() < promobitBlockedUntil) return "blocked";
  promobitLookupsLeft--;
  try {
    const { status, text } = await fetchText(`https://www.promobit.com.br/Redirect/to/${offerId}/`);
    if (status === 429 || status === 403) {
      promobitBlockedUntil = Date.now() + PROMOBIT_BLOCK_COOLDOWN_MS;
      return "blocked";
    }
    return status < 400 ? parsePromobitRedirect(text) : null;
  } catch {
    return null;
  } finally {
    await delay(PROMOBIT_LOOKUP_PAUSE_MS);
  }
}

async function collectPromobit(source: Source, { isSeen, minDiscountPercent }: CollectOptions): Promise<CollectResult> {
  // Em pausa: nem abre a lista, para o bloqueio expirar
  if (Date.now() < promobitBlockedUntil) return { offers: [], warning: promobitPausedMessage() };

  const { status, text } = await fetchText(source.url);
  if (status >= 400) throw new SourceError(`Promobit respondeu HTTP ${status}`);

  const listings = parsePromobitOffers(text);
  if (!listings) throw new SourceError("Estrutura de dados do Promobit não encontrada (o site mudou?)");

  const offers: RawOffer[] = [];
  for (const { offerId, ...listing } of listings) {
    if (isSeen(listing.sourceKey)) continue;

    // Vai ser descartada pelo desconto de qualquer jeito: não gasta consulta no Promobit
    if (computeDiscountPercent(listing.oldPrice ?? listing.price, listing.price) < minDiscountPercent) {
      offers.push({ ...listing, urls: [] });
      continue;
    }

    if (promobitLookupsLeft <= 0) {
      return { offers, warning: "cota de consultas ao Promobit da rodada usada — o resto entra numa próxima" };
    }
    const link = await promobitStoreLink(offerId);
    if (link === "blocked") {
      return { offers, warning: `Promobit bloqueou os acessos — ${promobitPausedMessage().toLowerCase()}` };
    }
    offers.push({ ...listing, urls: link ? [link] : [] });
  }
  return { offers };
}

// ---------- Pechinchou ----------

async function collectPechinchou(source: Source, { isSeen }: CollectOptions): Promise<CollectResult> {
  const { status, text } = await fetchText(source.url);
  if (status >= 400) throw new SourceError(`Pechinchou respondeu HTTP ${status}`);

  const promos = parsePechinchouPromos(text);
  if (!promos) throw new SourceError("Estrutura de dados do Pechinchou não encontrada (o site mudou?)");

  return { offers: promos.filter((offer) => !isSeen(offer.sourceKey)) };
}

// ---------- Canal público do Telegram ----------

/** Na primeira leitura de um canal, só entra o que saiu nessa janela (não enche a fila de post velho). */
const TELEGRAM_FIRST_READ_WINDOW_MS = 30 * 60_000;

async function collectTelegram(source: Source): Promise<CollectResult> {
  const channel = telegramChannelFrom(source.url);
  if (!channel) throw new SourceError(`"${source.url}" não é um canal público do Telegram (use t.me/nome ou @nome)`);

  const { status, text } = await fetchText(telegramPreviewUrl(channel));
  if (status >= 400) throw new SourceError(`Telegram respondeu HTTP ${status}`);

  const posts = parsePreviewPosts(text);
  if (posts.length === 0) throw new SourceError("Canal sem prévia pública (grupo e canal privado não funcionam)");

  const now = Date.now();
  const fresh = posts.filter((post) =>
    source.lastPostId !== null
      ? post.id > source.lastPostId
      : post.date !== null && Date.parse(post.date) >= now - TELEGRAM_FIRST_READ_WINDOW_MS,
  );

  const offers: RawOffer[] = [];
  for (const post of fresh) {
    const urls = extractUrls(post.text);
    const title = extractTitle(post.text);
    // Recado, enquete, sorteio: sem link ou sem título não é oferta
    if (urls.length === 0 || !title) continue;

    const { price, oldPrice } = parsePrices(post.text);
    offers.push({
      sourceKey: `telegram:${channel}:${post.id}`,
      title,
      urls,
      price,
      oldPrice,
      coupon: extractCoupon(post.text),
      // A foto do post às vezes é a arte do canal: prefere a da página do produto
      imageUrl: null,
      ...(post.photo ? { fallbackImageUrl: post.photo } : {}),
    });
  }

  return { offers, lastPostId: posts[posts.length - 1]!.id };
}

export async function collectSource(source: Source, options: CollectOptions): Promise<CollectResult> {
  switch (source.type) {
    case "PROMOBIT":
      return collectPromobit(source, options);
    case "PECHINCHOU":
      return collectPechinchou(source, options);
    case "TELEGRAM":
      return collectTelegram(source);
  }
}

// ---------- Foto do produto ----------

/** Foto da página do produto: imagem principal da Amazon, ou og:image. Melhor esforço — null se falhar. */
export async function findProductImage(productUrl: string): Promise<string | null> {
  const page = await openPage(productUrl);
  if (!page?.html) return null;

  const html = page.html;
  const candidate =
    html.match(/id="landingImage"[^>]*data-old-hires="(https:\/\/[^"]+)"/)?.[1] ??
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https:\/\/[^"']+)["']/i)?.[1] ??
    html.match(/<meta[^>]+content=["'](https:\/\/[^"']+)["'][^>]+property=["']og:image["']/i)?.[1] ??
    null;
  return candidate ? candidate.replace(/&amp;/g, "&") : null;
}
