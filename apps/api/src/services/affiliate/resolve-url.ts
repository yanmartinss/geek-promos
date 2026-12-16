import { BlockedAddressError, safeFetch } from "./safe-fetch.js";
import { hostOf, isMercadoLivreShowcase, reachedStore, storeFromHost } from "./stores.js";

const MAX_HOPS = 10;
const TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 1_500_000;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface PageResponse {
  status: number;
  location: string;
  html: string;
}

/** Abre uma URL sem seguir redirect. null = endereço bloqueado ou falha de rede (após 2 tentativas). */
export type PageOpener = (url: string) => Promise<PageResponse | null>;

export const openPage: PageOpener = async (url) => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await safeFetch(url, {
        method: "GET",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { "User-Agent": USER_AGENT, "Accept-Language": "pt-BR,pt;q=0.9", Accept: "text/html,*/*" },
      });
      let html = "";
      if (response.status < 300 && (response.headers.get("content-type") ?? "").includes("html")) {
        html = (await response.text()).slice(0, MAX_HTML_BYTES);
      } else {
        await response.body?.cancel().catch(() => {});
      }
      return { status: response.status, location: response.headers.get("location") ?? "", html };
    } catch (error) {
      if (error instanceof BlockedAddressError) return null;
      // falha de rede/timeout: tenta mais uma vez
    }
  }
  return null;
};

function absolute(value: string, base: string): string | null {
  try {
    return new URL(value.replace(/&amp;/g, "&").replace(/\\\//g, "/"), base).toString();
  } catch {
    return null;
  }
}

/** Próximo pulo escondido no HTML: meta refresh, location.href em JS, ou canonical/og:url da loja. */
export function nextHopInHtml(html: string, base: string): string | null {
  const refresh = html.match(/<meta[^>]+http-equiv=["']?refresh["']?[^>]+content=["'][^"']*url=([^"'>\s]+)/i);
  if (refresh) return absolute(refresh[1]!, base);

  const js = html.match(/(?:window\.|document\.)?location(?:\.href)?\s*(?:=|\.replace\(|\.assign\()\s*["']([^"']+)["']/i);
  if (js && /^https?:|^\//i.test(js[1]!)) return absolute(js[1]!, base);

  for (const pattern of [
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i,
    /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i,
  ]) {
    const match = html.match(pattern);
    const url = match && absolute(match[1]!, base);
    if (url && storeFromHost(hostOf(url))) return url;
  }
  return null;
}

/** Página intermediária (agregador, encurtador com botão) com UM único produto de loja: pega ele. */
export function singleProductInHtml(html: string): string | null {
  const text = html.replace(/\\u002F/gi, "/").replace(/\\\//g, "/").replace(/&amp;/g, "&");
  const found = new Map<string, string>();
  const patterns: [RegExp, (m: RegExpMatchArray) => [string, string]][] = [
    [
      /https?:\/\/(?:www\.)?amazon\.com\.br\/(?:[^"'\s<>]*\/)?(?:dp|gp\/product)\/([A-Z0-9]{10})/gi,
      (m) => [`amz:${m[1]!.toUpperCase()}`, `https://www.amazon.com.br/dp/${m[1]!.toUpperCase()}`],
    ],
    [/https?:\/\/(?:www\.)?mercadolivre\.com\.br\/[^"'\s<>?#]*\/p\/(MLB\d+)/gi, (m) => [`ml:${m[1]}`, m[0]]],
    [/https?:\/\/produto\.mercadolivre\.com\.br\/(MLB-\d+)[^"'\s<>?#]*/gi, (m) => [`ml:${m[1]}`, m[0]]],
    [/https?:\/\/(?:www\.)?shopee\.com\.br\/[^"'\s<>?#]*-i\.(\d+)\.(\d+)/gi, (m) => [`shp:${m[2]}`, m[0]]],
    [/https?:\/\/(?:[a-z]{2,3}\.)?aliexpress\.com\/item\/(\d+)\.html/gi, (m) => [`ali:${m[1]}`, m[0]]],
  ];

  for (const [pattern, toEntry] of patterns) {
    for (const match of text.matchAll(pattern)) {
      const [key, url] = toEntry(match);
      if (!found.has(key)) found.set(key, url);
    }
  }
  return found.size === 1 ? [...found.values()][0]! : null;
}

/**
 * Link de afiliado do ML de outra pessoa (meli.la, /sec) abre a VITRINE dela (/social/<perfil>),
 * não o produto. Só o card "card-featured" diz qual produto o link divulga; sem ele não chuta,
 * porque o carrossel da vitrine muda a cada acesso e mandaria o produto errado.
 */
export function productFromMercadoLivreShowcase(rawHtml: string): string | null {
  const html = rawHtml.replace(/\\u002F/gi, "/");
  const start = html.indexOf('"id":"card-featured"');
  if (start < 0) return null;

  const excerpt = html.slice(start, start + 40_000);
  const match =
    excerpt.match(/"url":"(?:https?:\/\/)?((?:www\.)?mercadolivre\.com\.br\/[^"?#]*\/p\/MLB\d+)/i) ??
    excerpt.match(/"url":"(?:https?:\/\/)?((?:produto|www)\.mercadolivre\.com\.br\/MLB-\d+[^"?#]*)/i);
  return match ? `https://${match[1]}` : null;
}

/**
 * Do link que chegou (encurtador, redirecionador, vitrine, link de afiliado de outra pessoa) até a
 * página da loja. Não depende de lista de encurtadores: segue pulo a pulo (até 10) e para assim que
 * chega na loja. Se não chegar, devolve o último endereço — quem chama confere com `reachedStore`.
 */
export async function resolveUrl(initialUrl: string, open: PageOpener = openPage): Promise<string> {
  let current = initialUrl.trim();
  if (!/^https?:\/\//i.test(current)) return current;

  const seen = new Set<string>();
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    if (reachedStore(current) || seen.has(current)) return current;
    seen.add(current);

    const page = await open(current);
    if (!page) return current;

    if (page.status >= 300 && page.status < 400 && page.location) {
      const next = absolute(page.location, current);
      if (!next) return current;
      current = next;
      continue;
    }

    if (isMercadoLivreShowcase(current)) return productFromMercadoLivreShowcase(page.html) ?? current;
    if (!page.html) return current;

    const next = nextHopInHtml(page.html, current) ?? singleProductInHtml(page.html);
    if (!next || next === current) return current;
    current = next;
  }
  return current;
}
