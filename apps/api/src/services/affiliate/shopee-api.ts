import { createHash } from "node:crypto";

/**
 * Shopee Affiliate Open API (Brasil): gera o link curto oficial (s.shopee.com.br/...), que credita
 * com segurança. Credenciais em https://affiliate.shopee.com.br → Open API. Portado do pega-oferta.
 */
const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";
const TIMEOUT_MS = 6000;
const MAX_CACHE = 2000;
const cache = new Map<string, string>();

export interface ShopeeCredentials {
  appId: string;
  secret: string;
}

/** Assinatura exigida pela Open API: sha256(appId + timestamp + payload + secret). */
export function shopeeSignature(credentials: ShopeeCredentials, timestamp: number, payload: string): string {
  return createHash("sha256").update(`${credentials.appId}${timestamp}${payload}${credentials.secret}`).digest("hex");
}

/** Sub-ID: só letras e números (o que a Shopee aceita). Ex.: nicho/canal, para ver as vendas por origem. */
function cleanSubId(value: string): string {
  return value.replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
}

/** Link curto oficial, ou null se a API falhar (quem chama mantém o link com utm_source=an_<id>). */
export async function shopeeShortLink(
  originUrl: string,
  credentials: ShopeeCredentials,
  subIds: string[] = ["geekpromos"],
): Promise<string | null> {
  const subs = subIds.map(cleanSubId).filter(Boolean).slice(0, 5);
  const cacheKey = `${subs.join(",")}|${originUrl}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const query = `mutation{generateShortLink(input:{originUrl:${JSON.stringify(originUrl)},subIds:${JSON.stringify(subs)}}){shortLink}}`;
  const payload = JSON.stringify({ query });
  const timestamp = Math.floor(Date.now() / 1000);

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        Authorization: `SHA256 Credential=${credentials.appId}, Timestamp=${timestamp}, Signature=${shopeeSignature(credentials, timestamp, payload)}`,
      },
      body: payload,
    });
    const data = (await response.json().catch(() => ({}))) as {
      data?: { generateShortLink?: { shortLink?: string } };
      errors?: { message?: string }[];
    };

    const link = data.data?.generateShortLink?.shortLink;
    if (link) {
      if (cache.size > MAX_CACHE) cache.clear();
      cache.set(cacheKey, link);
      return link;
    }
    console.warn(`⚠️  Shopee não gerou link curto: ${data.errors?.[0]?.message ?? `status ${response.status}`}`);
  } catch (error) {
    console.warn("⚠️  Falha ao falar com a API da Shopee:", error);
  }
  return null;
}
