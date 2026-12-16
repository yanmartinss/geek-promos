import type { Store } from "../../../generated/prisma/client.js";
import { config } from "../../config.js";
import { openPage, resolveUrl, type PageOpener } from "./resolve-url.js";
import { shopeeShortLink } from "./shopee-api.js";
import { detectStore, extractStoreProductId, reachedStore } from "./stores.js";
import { applyTags, hasOwnTag, stripForeignParams, type AffiliateTags } from "./tags.js";

export { applyTags, hasOwnTag, stripForeignParams, type AffiliateTags } from "./tags.js";
export { detectStore, extractStoreProductId, reachedStore } from "./stores.js";

export type AffiliateLinkResult =
  | { ok: true; affiliateUrl: string; productUrl: string; store: Store; externalId: string }
  | { ok: false; reason: string };

/**
 * Pipeline completo para um link vindo de fora (Promobit, canal do Telegram...):
 * desencurta → exige página de produto de loja oficial → troca o rastreio pelas suas tags →
 * (Shopee com API) link curto oficial → confere que a sua tag está no link final.
 */
export async function toAffiliateLink(
  rawUrl: string,
  { tags = config.affiliate, open = openPage, subIds }: { tags?: AffiliateTags; open?: PageOpener; subIds?: string[] } = {},
): Promise<AffiliateLinkResult> {
  const resolved = await resolveUrl(rawUrl, open);

  if (!reachedStore(resolved)) return { ok: false, reason: `Sem link oficial de loja (${resolved.slice(0, 80)})` };

  const store = detectStore(resolved);
  if (!store) return { ok: false, reason: "Loja não suportada" };

  const productUrl = stripForeignParams(resolved);
  const externalId = extractStoreProductId(productUrl, store);
  if (!externalId) return { ok: false, reason: `Link da ${store} não é página de produto` };

  const tagged = applyTags(productUrl, tags);
  if (!tagged) return { ok: false, reason: `Sem conta de afiliado configurada para ${store}` };

  let affiliateUrl = tagged.url;
  if (store === "SHOPEE" && tags.shopeeApi) {
    affiliateUrl = (await shopeeShortLink(productUrl, tags.shopeeApi, subIds)) ?? affiliateUrl;
  }

  if (!hasOwnTag(affiliateUrl, tags)) return { ok: false, reason: "Link final sem a sua tag" };

  return { ok: true, affiliateUrl, productUrl, store, externalId };
}
