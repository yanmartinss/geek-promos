import type { Store } from "../../../generated/prisma/client.js";
import { detectStore, extractStoreProductId, hostOf } from "./stores.js";

/** Suas contas de afiliado — null = loja sem conta configurada (ofertas dela são descartadas). */
export interface AffiliateTags {
  amazonTag: string | null;
  mercadoLivre: { word: string; tool: string } | null;
  shopeeId: string | null;
  /** Credenciais da Shopee Affiliate Open API: quando presentes, o link vira s.shopee.com.br. */
  shopeeApi: { appId: string; secret: string } | null;
  aliexpressKey: string | null;
}

/** Parâmetros de rastreio de terceiros: outro afiliado, campanhas, clique de anúncio. */
const FOREIGN_PARAMS = [
  "tag", "ref", "ref_", "linkCode", "linkId", "ascsubtag", "btn_type", "btn_ref", "creative", "creativeASIN", "camp",
  "matt_tool", "matt_word", "matt_event_ts", "matt_d2id", "forceInApp",
  "mmp_pid", "uls_trackid", "sp_atk", "xptdk", "af_siteid", "af_sub_siteid", "af_click_lookback",
  "aff_fcid", "aff_fsk", "aff_platform", "aff_short_key", "sk",
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid",
];

export function stripForeignParams(url: string): string {
  try {
    const parsed = new URL(url);
    for (const param of FOREIGN_PARAMS) parsed.searchParams.delete(param);
    return parsed.toString();
  } catch {
    return url;
  }
}

export interface TaggedLink {
  url: string;
  store: Store;
}

/**
 * Troca o rastreio de terceiros pelas SUAS tags. null = loja não reconhecida ou sem conta
 * configurada. A Shopee com API configurada ganha o link curto oficial depois (`shopee-api.ts`).
 */
export function applyTags(productUrl: string, tags: AffiliateTags): TaggedLink | null {
  const store = detectStore(productUrl);
  if (!store) return null;

  let url: URL;
  try {
    url = new URL(stripForeignParams(productUrl));
  } catch {
    return null;
  }

  switch (store) {
    case "AMAZON": {
      if (!tags.amazonTag) return null;
      const asin = extractStoreProductId(productUrl, "AMAZON");
      if (asin) return { store, url: `https://www.amazon.com.br/dp/${asin}?tag=${encodeURIComponent(tags.amazonTag)}` };
      url.searchParams.set("tag", tags.amazonTag);
      return { store, url: url.toString() };
    }

    case "MERCADO_LIVRE": {
      if (!tags.mercadoLivre) return null;
      url.searchParams.set("matt_word", tags.mercadoLivre.word);
      url.searchParams.set("matt_tool", tags.mercadoLivre.tool);
      return { store, url: url.toString() };
    }

    case "SHOPEE": {
      if (!tags.shopeeId) return null;
      url.searchParams.set("utm_source", `an_${tags.shopeeId}`);
      url.searchParams.set("utm_medium", "affiliates");
      return { store, url: url.toString() };
    }

    case "ALIEXPRESS": {
      // AliExpress Portals: a chave da conta vai no deep link oficial apontando pro produto limpo.
      if (!tags.aliexpressKey) return null;
      const itemId = extractStoreProductId(productUrl, "ALIEXPRESS");
      const target = itemId ? `https://pt.aliexpress.com/item/${itemId}.html` : `${url.origin}${url.pathname}`;
      return {
        store,
        url: `https://s.click.aliexpress.com/deep_link.htm?aff_short_key=${encodeURIComponent(tags.aliexpressKey)}&dl_target_url=${encodeURIComponent(target)}`,
      };
    }
  }
}

/**
 * O link carrega a SUA tag? Última trava antes de enviar: link sem a sua tag nunca sai.
 * Link curto s.shopee.com.br só é aceito com a API configurada — aí foi a sua conta que o gerou
 * (links de terceiros nunca chegam aqui sem antes serem desencurtados até a página do produto).
 */
export function hasOwnTag(link: string, tags: AffiliateTags): boolean {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return false;
  }
  const host = hostOf(link);

  if (host === "s.shopee.com.br") return tags.shopeeApi !== null;
  if (host === "s.click.aliexpress.com") {
    return tags.aliexpressKey !== null && url.searchParams.get("aff_short_key") === tags.aliexpressKey;
  }

  switch (detectStore(link)) {
    case "AMAZON":
      return tags.amazonTag !== null && url.searchParams.get("tag") === tags.amazonTag;
    case "MERCADO_LIVRE":
      return (
        tags.mercadoLivre !== null &&
        url.searchParams.get("matt_word") === tags.mercadoLivre.word &&
        url.searchParams.get("matt_tool") === tags.mercadoLivre.tool
      );
    case "SHOPEE":
      return tags.shopeeId !== null && url.searchParams.get("utm_source") === `an_${tags.shopeeId}`;
    default:
      return false;
  }
}
