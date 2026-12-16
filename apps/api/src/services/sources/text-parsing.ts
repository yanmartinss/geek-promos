/**
 * Leitura de ofertas escritas em texto livre (posts de canais do Telegram). Portado do
 * pega-oferta (`preco.ts` e `parser.ts`) — funções puras, cobertas por text-parsing.test.ts.
 */

export function parseBrazilianNumber(value: string): number {
  const clean = value.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
  const number = Number(clean);
  return Number.isFinite(number) ? number : 0;
}

/**
 * Frete: o valor que vem depois de "frete" na MESMA linha, com até 12 palavras no meio
 * ("frete R$ 15", "frete para SP: a partir de R$ 15"). Vírgula, ponto, "!" e "|" fecham a frase
 * ("Frete rápido, por R$ 99" é o preço). Nunca leva o valor da linha de baixo nem frete grátis.
 */
const FREE_SHIPPING = /^(?:gr[aá]tis|gratuito|free|incluso|inclu[ií]do)$/i;
const SHIPPING = /frete((?:(?:[ \t]*[:=–-][ \t]*|[ \t]+)[A-Za-zÀ-ÿ0-9/]+){0,12})[ \t]*[:=–-]?[ \t]*R\$\s*([\d.,]+)/gi;

/**
 * "por", "apenas", "só", "agora" e "hoje" anunciam o preço. Colados no frete ("frete por R$ 12")
 * ou depois de verbo ("frete sai por R$ 12") ainda falam do frete. Depois de outra palavra
 * ("frete Full por R$ 99") é o preço do produto.
 */
const ANNOUNCES_PRICE = /^(?:por|apenas|s[oó]|agora|hoje)$/i;
const SHIPPING_VERB = /^(?:sai|saindo|fica|ficando|custa|custando|[eé]|est[aá]|vai|vem)$/i;

function talksAboutShipping(middle: string): boolean {
  const words = middle.split(/[^A-Za-zÀ-ÿ0-9/]+/).filter(Boolean);
  if (words.some((word) => FREE_SHIPPING.test(word))) return false;
  return words.every(
    (word, i) =>
      !ANNOUNCES_PRICE.test(word) || i === 0 || SHIPPING_VERB.test(words[i - 1]!) || ANNOUNCES_PRICE.test(words[i - 1]!),
  );
}

/** Outros valores que não são o preço do produto: parcela, mínimo de compra, cashback, economia. */
const NOT_A_PRICE = new RegExp(
  `(?:\\d{1,2}\\s*x\\s*(?:de\\s*)?|parcelas?\\s+de\\s*|acima\\s+de\\s*|compras?\\s+(?:a\\s+partir\\s+)?de\\s*|m[ií]nimo\\s+(?:de\\s*)?|cashback\\s+(?:de\\s*)?|economi[az]e?\\s+(?:de\\s*)?)R\\$\\s*[\\d.,]+`,
  "gi",
);

const VALUE = /R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/i;

export interface ParsedPrices {
  price: number;
  oldPrice: number | null;
}

export function parsePrices(text: string): ParsedPrices {
  const shippingValues: number[] = [];
  const withoutShipping = text.replace(SHIPPING, (whole: string, middle: string, value: string, position: number) => {
    if (!talksAboutShipping(middle)) return whole;
    // "frete Full de R$ 149,90 por R$ 99,90": é o "de ... por" do produto, não frete
    const after = text.slice(position + whole.length);
    if (/(?:^|[^A-Za-zÀ-ÿ0-9])de$/i.test(middle) && /^[ \t]*~?[ \t]*\*?[ \t]*por\b/i.test(after)) return whole;
    shippingValues.push(parseBrazilianNumber(value));
    return " ";
  });
  const clean = withoutShipping.replace(NOT_A_PRICE, " ");
  const result = (price: number, old: number | null): ParsedPrices => ({ price, oldPrice: old && old > price ? old : null });

  // "De R$ X por R$ Y" escrito na mensagem vale mais que qualquer chute
  const fromTo = clean.match(new RegExp(`\\bde\\s*:?\\s*~?${VALUE.source}~?[\\s\\S]{0,40}?\\bpor\\s*:?\\s*\\*?${VALUE.source}`, "i"));
  if (fromTo) {
    const price = parseBrazilianNumber(fromTo[2]!);
    if (price > 0) return result(price, parseBrazilianNumber(fromTo[1]!));
  }

  const found: number[] = [];
  for (const match of clean.matchAll(new RegExp(VALUE.source, "gi"))) {
    const value = parseBrazilianNumber(match[1]!);
    if (value > 0) found.push(value);
  }

  if (found.length === 0) {
    // Só sobrou valor lido como frete ("Fone com frete para todo o Brasil R$ 99,90"): uma mensagem
    // de oferta sem preço nenhum é bem mais rara que esse "frete" ser o preço.
    const only = shippingValues.find((value) => value > 0);
    return only ? result(only, null) : { price: 0, oldPrice: null };
  }
  if (found.length === 1) return result(found[0]!, null);

  // Vários valores sem "de/por": o menor é o atual e o maior o antigo, só se for um desconto
  // plausível (até 90%). Diferença maior é outra coisa (ex.: valor de outro produto).
  const sorted = [...found].sort((a, b) => a - b);
  const price = sorted[0]!;
  const old = sorted[sorted.length - 1]!;
  return result(price, old > price && price >= old * 0.1 ? old : null);
}

/** Palavras que aparecem depois de "cupom"/"código" e nunca são o código. */
const NOT_A_COUPON = new Set([
  "DE", "DO", "DA", "POR", "PARA", "COM", "LINK", "LOJA", "OFERTA", "GRATIS", "ABAIXO", "ACIMA", "AQUI",
  "AGORA", "HOJE", "NO", "NA", "EXCLUSIVO", "EXCLUSIVA", "PROMOCIONAL", "DESCONTO", "DISPONIVEL", "VALIDO",
  "ATIVO", "APLICADO", "AUTOMATICO", "CARRINHO", "SITE", "APP", "PAGINA", "PRODUTO", "FRETE", "CUPOM",
  "CUPONS", "CODIGO", "NOVO", "NOVA", "SECRETO", "SECRETA", "ESPECIAL", "MELI", "SHOPEE", "AMAZON",
]);

/** Tem cara de código de cupom? Código de verdade é em maiúsculas ou tem número (MELI20, VALE10). */
export function looksLikeCouponCode(raw: string): boolean {
  const code = (raw || "").trim();
  if (code.length < 4 || code.length > 22) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(code)) return false;
  if (NOT_A_COUPON.has(code.toUpperCase())) return false;
  return /\d/.test(code) || code === code.toUpperCase();
}

export function extractCoupon(text: string): string | null {
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, " ");
  const patterns = [
    /\b(?:cupom|c[oó]digo|use\s+o\s+cupom|aplicar)\s*[:\-]?\s*[`"'*]?([A-Za-z0-9_-]{4,22})[`"'*]?/gi,
    /🏷️?\s*(?:cupom:?\s*)?[`*]?([A-Z0-9]{5,18})\b/g,
  ];
  for (const pattern of patterns) {
    for (const match of withoutUrls.matchAll(pattern)) {
      if (match[1] && looksLikeCouponCode(match[1])) return match[1].toUpperCase();
    }
  }
  // Falou de cupom e tem um código em maiúsculas com número (ex.: "código promocional VALE10")
  if (/\b(?:cupom|c[oó]digo)\b/i.test(withoutUrls)) {
    const match = withoutUrls.match(/\b([A-Z]{2,}\d+[A-Z0-9]*)\b/);
    if (match && looksLikeCouponCode(match[1]!)) return match[1]!;
  }
  return null;
}

/** Links que nunca são da oferta: convite de grupo, rede social etc. */
const NOT_AN_OFFER_HOST =
  /(^|\.)(chat\.whatsapp\.com|wa\.me|whatsapp\.com|t\.me|telegram\.me|instagram\.com|facebook\.com|fb\.me|youtube\.com|youtu\.be|tiktok\.com|twitter\.com|x\.com|linktr\.ee|discord\.gg)$/i;

function trimLinkEnd(url: string): string {
  return url.replace(/[.,;:!?*_~'"”’)\]]+$/, "");
}

/** Todos os links da mensagem, na ordem, sem convite de grupo/rede social. Aceita link sem "https://". */
export function extractUrls(text: string): string[] {
  const found: { position: number; url: string }[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>()]+/gi)) {
    found.push({ position: match.index ?? 0, url: trimLinkEnd(match[0]) });
  }

  // Canais costumam mandar o link sem "https://" (amzn.to/xyz, meli.la/abc)
  const withoutScheme =
    /(?:^|[\s(*_~])((?:[a-z0-9-]+\.)*(?:amzn\.[a-z]{2,3}|a\.co|amazon\.com(?:\.br)?|meli\.la|mercadoli[vb]re\.com(?:\.br)?|shopee\.com\.br|shope\.ee|shp\.ee|aliexpress\.com|bit\.ly|tinyurl\.com|cutt\.ly)\/[^\s<>()]+)/gi;
  for (const match of text.matchAll(withoutScheme)) {
    if (/https?:\/\/$/i.test(text.slice(0, (match.index ?? 0) + match[0].indexOf(match[1]!)))) continue;
    found.push({ position: match.index ?? 0, url: `https://${trimLinkEnd(match[1]!)}` });
  }

  const seen = new Set<string>();
  return found
    .sort((a, b) => a.position - b.position)
    .map((entry) => entry.url)
    .filter((url) => {
      let host = "";
      try {
        host = new URL(url).hostname;
      } catch {
        return false;
      }
      if (NOT_AN_OFFER_HOST.test(host) || seen.has(url)) return false;
      seen.add(url);
      return true;
    });
}

/** Tira emoji, markdown e pontuação de enfeite do título. */
export function cleanTitle(raw: string): string {
  return (raw || "")
    .replace(/[️‍]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/[*_~`]/g, "")
    .replace(/^[\s•\-–—|\]>]+|[\s•\-–—|[]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Primeira linha que parece nome de produto (não preço, cupom ou chamada de link). */
export function extractTitle(text: string): string | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => cleanTitle(line.replace(/https?:\/\/\S+/gi, "")))
    .filter((line) => line.length >= 6);

  const candidate = lines.find(
    (line) => !/^(de\s+r\$|por\s+r\$|r\$|cupom|use\s+o\s+cupom|compre\s+aqui|link|loja)/i.test(line),
  );
  if (!candidate) return null;

  // Remove trechos de preço/cupom colados no fim da linha
  const trimmed = candidate.replace(/\s*(?:de\s+)?R\$\s*[\d.,]+.*$/i, "").replace(/\s*cupom\s*:?.*$/i, "").trim();
  const title = trimmed.length >= 4 ? trimmed : candidate;

  // Tudo em caixa alta: normaliza a capitalização
  if (title === title.toUpperCase() && title.length > 10) {
    return title.charAt(0).toUpperCase() + title.slice(1).toLowerCase();
  }
  return title.slice(0, 140);
}
