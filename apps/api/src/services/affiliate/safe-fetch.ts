import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/**
 * Links que chegam de fontes externas (Promobit, canais do Telegram...) são abertos pelo servidor
 * para desencurtar. Sem esse filtro, um link para 127.0.0.1, 192.168.x.x ou 169.254.169.254 faria
 * o servidor acessar a própria máquina ou a rede interna (SSRF). Só passa endereço público, e cada
 * redirecionamento é checado de novo. Portado do `rede-segura.ts` do pega-oferta.
 */

const blocked = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(network, bits, "ipv4");
}
for (const [network, bits] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
  ["2001:db8::", 32],
] as const) {
  blocked.addSubnet(network, bits, "ipv6");
}

/** IPv4 escondido dentro de um IPv6 (::ffff:127.0.0.1, 64:ff9b::7f00:1, ::127.0.0.1). */
function embeddedIpv4(ip: string): string | null {
  const value = ip.toLowerCase();
  const dotted = value.match(/^(?:::ffff:|::|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) return dotted[1]!;
  const hex = value.match(/^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const a = Number.parseInt(hex[1]!, 16);
    const b = Number.parseInt(hex[2]!, 16);
    return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
  }
  return null;
}

export function isPrivateIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, "").split("%")[0]!;
  const version = isIP(clean);
  if (version === 4) return blocked.check(clean, "ipv4");
  if (version === 6) {
    const v4 = embeddedIpv4(clean);
    return v4 ? blocked.check(v4, "ipv4") : blocked.check(clean, "ipv6");
  }
  return true;
}

export type HostResolver = (host: string) => Promise<string[]>;

const dnsResolver: HostResolver = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((record) => record.address);

/** A URL é http(s), sem credenciais, e TODOS os IPs do host são públicos? */
export async function isPublicUrl(url: string, resolve: HostResolver = dnsResolver): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost")) return false;
  if (isIP(host)) return !isPrivateIp(host);

  try {
    const ips = await resolve(host);
    return ips.length > 0 && ips.every((ip) => !isPrivateIp(ip));
  } catch {
    return false;
  }
}

export class BlockedAddressError extends Error {
  constructor(url: string) {
    super(`Endereço local/privado bloqueado: ${url}`);
  }
}

/**
 * fetch que só acessa endereço público. Sempre usa redirect "manual": devolve a resposta 3xx para
 * quem chamou seguir (e checar) o próximo pulo.
 */
export async function safeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (!(await isPublicUrl(url))) throw new BlockedAddressError(url);
  return fetch(url, { ...init, redirect: "manual" });
}
