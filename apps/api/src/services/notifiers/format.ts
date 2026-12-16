import { NO_CONTEXT, type Offer, type OfferContext } from "./types.js";

export const LOWEST_PRICE_LINE = "🔥 Menor preço dos últimos 90 dias";

function formatPriceCompact(value: unknown): string {
  const amount = Number(value);
  return amount.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function formatDiscountPercent(value: unknown): string {
  return `${Math.round(Number(value))}%`;
}

/** "De: R$ 89,90" */
export function formatOriginalPriceLine(offer: Offer): string {
  return `De: ${formatPriceCompact(offer.originalPrice)}`;
}

/** "Por: R$ 62,93 no PIX (30% OFF)" — payment method always shown, defaulting to à vista. */
export function formatPriceLine(offer: Offer): string {
  const paymentMethod = offer.paymentMethod ?? "à vista";
  return `Por: ${formatPriceCompact(offer.promotionalPrice)} ${paymentMethod} (${formatDiscountPercent(offer.discountPercent)} OFF)`;
}

function buildCaption(
  offer: Offer,
  { includeLink, isLowestPrice }: { includeLink: boolean } & OfferContext,
): string {
  const lines = [offer.title, ""];

  if (offer.isInternational) {
    lines.push(
      "🌍 Produto internacional — entrega mais demorada e pode ter taxação na alfândega",
      "",
    );
  }

  lines.push(formatOriginalPriceLine(offer));

  if (offer.coupon) {
    lines.push(`${formatPriceLine(offer)} com cupom:`, offer.coupon);
  } else {
    lines.push(formatPriceLine(offer));
  }

  if (isLowestPrice) {
    lines.push("", LOWEST_PRICE_LINE);
  }

  if (includeLink) {
    lines.push("", `🔗 ${offer.affiliateUrl}`);
  }

  return lines.join("\n");
}

/** Bem abaixo do limite de 1024 da legenda do Telegram, sobrando espaço pro título/preço/cupom. */
const MAX_INLINE_LINK_LENGTH = 300;

function hasShortAffiliateLink(offer: Offer): boolean {
  return offer.affiliateUrl.length <= MAX_INLINE_LINK_LENGTH;
}

/** Link de afiliado do ML pode passar de 1KB por causa do tracking — nesse caso vai num botão em vez da legenda, pra não estourar o limite do Telegram. */
export function formatTelegramCaption(offer: Offer, context: OfferContext = NO_CONTEXT): string {
  return buildCaption(offer, { ...context, includeLink: hasShortAffiliateLink(offer) });
}

/** Quando o link não coube na legenda (ver hasShortAffiliateLink), o notifier precisa oferecer um botão. */
export function needsLinkButton(offer: Offer): boolean {
  return !hasShortAffiliateLink(offer);
}

export function formatWhatsAppCaption(offer: Offer, context: OfferContext = NO_CONTEXT): string {
  return buildCaption(offer, { ...context, includeLink: true });
}

/** Plataformas de texto curto (publicadas via Buffer). */
export type SocialPlatform = "X" | "THREADS" | "BLUESKY";

/** Limite de caracteres e quanto o link conta (no X, qualquer link conta 23; nos outros, o tamanho real). */
const SOCIAL_LIMITS: Record<SocialPlatform, { limit: number; linkLength: number | null }> = {
  X: { limit: 280, linkLength: 23 },
  BLUESKY: { limit: 300, linkLength: null },
  THREADS: { limit: 500, linkLength: null },
};

/** Folga para emoji, que conta como 2 em algumas redes. */
const EMOJI_SLACK = 6;

function charLength(text: string): number {
  return [...text].length;
}

/**
 * Texto curto para X/Threads/Bluesky (portado do `texto-redes.ts` do pega-oferta): título (cortado
 * com "…" se preciso), preço/desconto/cupom, selo de menor preço e o link inteiro no fim.
 * Devolve null se nem com o título mínimo cabe — acontece com links enormes (ex.: rastreio do ML)
 * em redes que contam o link inteiro.
 */
export function formatSocialText(offer: Offer, platform: SocialPlatform, context: OfferContext = NO_CONTEXT): string | null {
  const { limit, linkLength } = SOCIAL_LIMITS[platform];
  const link = offer.affiliateUrl;

  const coupon = offer.coupon ? ` · cupom ${offer.coupon}` : "";
  const discount = Math.round(Number(offer.discountPercent));
  // toLocaleString usa espaço não separável (U+00A0) depois do "R$"; nas redes vai espaço comum
  const price = formatPriceCompact(offer.promotionalPrice).replace(/ /g, " ");
  const priceLine = `💰 ${price}${discount > 0 ? ` (-${discount}%)` : ""}${coupon}`;
  const rest = `\n${priceLine}${context.isLowestPrice ? `\n${LOWEST_PRICE_LINE}` : ""}\n🛒 `;

  const titleSpace = limit - (linkLength ?? charLength(link)) - charLength(rest) - charLength("🔥 ") - EMOJI_SLACK;
  const MIN_TITLE = 10;
  if (titleSpace < MIN_TITLE) return null;

  const title =
    charLength(offer.title) > titleSpace ? `${[...offer.title].slice(0, titleSpace - 1).join("").trim()}…` : offer.title;

  return `🔥 ${title}${rest}${link}`;
}
