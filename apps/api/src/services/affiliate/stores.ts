import type { Store } from "../../../generated/prisma/client.js";

/**
 * Domínios reais de cada loja (lista fixa, portada do pega-oferta). Nada de "amazon.<qualquer coisa>":
 * amazon.zz ou shopee.xyz podem ser registrados por qualquer um e não são loja oficial.
 */
const STORE_DOMAINS: Record<Store, readonly string[]> = {
  AMAZON: ["amazon.com.br", "amazon.com"],
  MERCADO_LIVRE: ["mercadolivre.com.br", "mercadolivre.com", "mercadolibre.com"],
  SHOPEE: ["shopee.com.br"],
  ALIEXPRESS: ["aliexpress.com", "aliexpress.us"],
};

const STORES = Object.keys(STORE_DOMAINS) as Store[];

export function hostOf(url: string): string {
  const trimmed = (url || "").trim();
  try {
    return new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

/** Loja dona do host: o domínio oficial ou um subdomínio dele. */
export function storeFromHost(host: string): Store | null {
  for (const store of STORES) {
    if (STORE_DOMAINS[store].some((domain) => host === domain || host.endsWith(`.${domain}`))) return store;
  }
  return null;
}

/**
 * Loja pelo domínio, incluindo os encurtadores oficiais (amzn.to, a.co, meli.la, s.shopee, shope.ee,
 * s.click.aliexpress). Serve para decidir se vale a pena desencurtar — não garante que é página de produto.
 */
export function detectStore(url: string): Store | null {
  const host = hostOf(url);
  if (!host) return null;
  const store = storeFromHost(host);
  if (store) return store;
  if (/(^|\.)(amzn\.[a-z.]+|a\.co)$/.test(host)) return "AMAZON";
  if (/(^|\.)meli\.la$/.test(host)) return "MERCADO_LIVRE";
  if (/(^|\.)(shope\.ee|shp\.ee)$/.test(host)) return "SHOPEE";
  return null;
}

/** Vitrine de afiliado do ML (/social/<perfil>): mostra o produto de outra pessoa, não é o produto. */
export function isMercadoLivreShowcase(url: string): boolean {
  return /mercadoli[vb]re\.com(\.[a-z]{2})?\/social\//i.test(url || "");
}

/**
 * Chegou na loja de verdade (domínio oficial que não é encurtador, vitrine nem página de erro/login)?
 * Daqui pra frente o desencurtador para: a loja às vezes joga robô pra página de erro.
 */
export function reachedStore(url: string): boolean {
  const host = hostOf(url);
  if (!storeFromHost(host)) return false;
  // Encurtadores que moram em subdomínio da própria loja
  if (/^(s\.shopee\.|s\.click\.aliexpress\.|a\.aliexpress\.)/.test(host)) return false;
  if (/mercadoli[vb]re\.com(\.[a-z]{2})?\/(sec|social)\//i.test(url)) return false;

  let path = "";
  try {
    path = new URL(/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`).pathname;
  } catch {
    return false;
  }
  return !/\/(unsupported|error|captcha|login|signin)(\.html)?([/?#]|$)/i.test(path);
}

const ASIN_PATTERN = /(?:\/dp\/|\/gp\/product\/|\/gp\/aw\/d\/|\/product\/)([A-Z0-9]{10})(?:[/?#]|$)/i;

/** ID do produto na loja — o mesmo formato que os scrapers usam como `externalId`. */
export function extractStoreProductId(url: string, store: Store): string | null {
  switch (store) {
    case "AMAZON": {
      const match = url.match(ASIN_PATTERN);
      return match ? match[1]!.toUpperCase() : null;
    }
    case "MERCADO_LIVRE": {
      const match = url.match(/MLB-?\d{7,14}/i);
      return match ? match[0].replace("-", "").toUpperCase() : null;
    }
    case "SHOPEE": {
      const match = url.match(/-i\.(\d+)\.(\d+)/) ?? url.match(/\/product\/(\d+)\/(\d+)/);
      return match ? `${match[1]}.${match[2]}` : null;
    }
    case "ALIEXPRESS": {
      const match = url.match(/\/item\/(\d+)\.html/);
      return match ? match[1]! : null;
    }
  }
}
