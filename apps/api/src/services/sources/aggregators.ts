/**
 * Parsers dos agregadores (Promobit e Pechinchou). As duas páginas são Next.js e trazem as
 * ofertas embutidas em <script id="__NEXT_DATA__">. Funções puras — a parte de rede fica em
 * collectors.ts. Se o site mudar o formato, estes parsers devolvem lista vazia (e o log avisa).
 */
import type { RawOffer } from "./types.js";
import { cleanTitle } from "./text-parsing.js";

const MAX_PROMOBIT_OFFERS = 24;
const MAX_PECHINCHOU_OFFERS = 30;

export function extractNextData(html: string): unknown {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function pageProps(html: string): Record<string, unknown> | null {
  const data = extractNextData(html) as { props?: { pageProps?: Record<string, unknown> } } | null;
  return data?.props?.pageProps ?? null;
}

function toPrice(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function toCoupon(value: unknown): string | null {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return code.length >= 3 ? code : null;
}

interface PromobitOffer {
  offerId?: number;
  offerTitle?: string;
  offerPrice?: number;
  offerOldPrice?: number;
  offerCoupon?: string | null;
  offerPhoto?: string | null;
  storeDomain?: string | null;
}

/** Oferta do Promobit: o link da loja não vem na lista — sai de /Redirect/to/<offerId>/. */
export interface PromobitListing extends Omit<RawOffer, "urls"> {
  offerId: number;
}

export function parsePromobitOffers(html: string): PromobitListing[] | null {
  const props = pageProps(html);
  if (!props) return null;

  const serverOffers = props.serverOffers as { offers?: PromobitOffer[] } | undefined;
  const raw = [...(serverOffers?.offers ?? []), ...((props.serverFeaturedOffers as PromobitOffer[] | undefined) ?? [])];

  const seen = new Set<number>();
  const listings: PromobitListing[] = [];

  for (const offer of raw) {
    if (!offer.offerId || !offer.offerTitle || seen.has(offer.offerId)) continue;
    seen.add(offer.offerId);
    // Oferta "da própria Promobit" não tem loja de verdade para levar a sua tag
    if (/(^|\.)promobit\.com\.br$/i.test(offer.storeDomain ?? "")) continue;

    const price = toPrice(offer.offerPrice);
    const old = toPrice(offer.offerOldPrice);
    const photo = offer.offerPhoto ?? "";

    listings.push({
      offerId: offer.offerId,
      sourceKey: `promobit:${offer.offerId}`,
      title: cleanTitle(offer.offerTitle).slice(0, 140),
      price,
      oldPrice: old > price && price > 0 ? old : null,
      coupon: toCoupon(offer.offerCoupon),
      imageUrl: photo ? (photo.startsWith("http") ? photo : `https://i.promobit.com.br${photo}`) : null,
    });
  }

  return listings.slice(0, MAX_PROMOBIT_OFFERS);
}

/** Destino real da página /Redirect/to/<id>/ do Promobit (com a tag DELES — o motor troca pela sua). */
export function parsePromobitRedirect(html: string): string | null {
  const target =
    html.match(/\bl\s*=\s*["'](https?:\/\/[^"']+)["']/)?.[1] ??
    html.match(/<a href="(https?:\/\/[^"]+)"[^>]*>\s*clique aqui/i)?.[1] ??
    null;
  return target ? target.replace(/&amp;/g, "&") : null;
}

interface PechinchouPromo {
  id?: number;
  title?: string;
  price?: string | number | null;
  old_price?: string | number | null;
  image?: string | null;
  long_url?: string | null;
  short_url?: string | null;
  status?: string | null;
  coupons?: ({ coupon?: string | null } | string)[] | null;
}

/** Pechinchou já traz o link direto da loja (com a tag deles) em long_url/short_url. */
export function parsePechinchouPromos(html: string): RawOffer[] | null {
  const props = pageProps(html);
  if (!props) return null;

  const promos = ((props.promos as { results?: PechinchouPromo[] } | undefined)?.results ?? []).slice(0, MAX_PECHINCHOU_OFFERS);
  const offers: RawOffer[] = [];

  for (const promo of promos) {
    const title = cleanTitle(promo.title ?? "").slice(0, 140);
    const price = toPrice(promo.price);
    const urls = [promo.long_url, promo.short_url].filter((url): url is string => Boolean(url?.trim())).map((url) => url.trim());
    // Encerrada, sem preço (brinde/sorteio) ou sem link: não é oferta para postar
    if (!promo.id || !title || price <= 0 || urls.length === 0 || (promo.status && promo.status !== "ACTIVE")) continue;

    const old = toPrice(promo.old_price);
    const coupon = (promo.coupons ?? []).map((c) => (typeof c === "string" ? c : (c?.coupon ?? ""))).find((c) => toCoupon(c));

    offers.push({
      sourceKey: `pechinchou:${promo.id}`,
      title,
      urls: [...new Set(urls)],
      price,
      oldPrice: old > price ? old : null,
      coupon: toCoupon(coupon),
      imageUrl: promo.image?.startsWith("http") ? promo.image : null,
    });
  }

  return offers;
}
