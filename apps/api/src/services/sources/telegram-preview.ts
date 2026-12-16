/**
 * Leitura de canal PÚBLICO do Telegram pela prévia da web (https://t.me/s/<canal>): sem login,
 * sem API ID e sem número de telefone — não há conta para ser banida. Só funciona com canal
 * público com a prévia ligada (a maioria dos canais de oferta). Portado do pega-oferta.
 */

export interface TelegramPost {
  /** Número do post no canal (cresce a cada post). */
  id: number;
  text: string;
  /** Foto do post (https), ou null. */
  photo: string | null;
  /** Data do post (ISO), ou null se a prévia não informar. */
  date: string | null;
}

const CHANNEL_NAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;

/** "https://t.me/canal", "t.me/s/canal", "@canal" ou "canal" → "canal". null se não for canal público. */
export function telegramChannelFrom(value: string | null | undefined): string | null {
  const raw = (value || "").trim();
  if (!raw) return null;
  if (raw.startsWith("@")) return CHANNEL_NAME.test(raw.slice(1)) ? raw.slice(1) : null;
  if (CHANNEL_NAME.test(raw)) return raw;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!/^(www\.)?(t\.me|telegram\.me)$/i.test(url.hostname)) return null;

  const parts = url.pathname.split("/").filter(Boolean);
  const name = parts[0] === "s" ? parts[1] : parts[0];
  // t.me/+convite e t.me/joinchat/... são grupos privados: não têm prévia pública
  if (!name || name === "joinchat" || !CHANNEL_NAME.test(name)) return null;
  return name;
}

export function telegramPreviewUrl(channel: string): string {
  return `https://t.me/s/${channel}`;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** HTML do texto do post → texto puro, com o endereço real de cada link. */
export function htmlToText(html: string): string {
  const withLinks = html.replace(/<a\b[^>]*?\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, inner: string) => {
    const target = decodeEntities(href).trim();
    const visible = decodeEntities(inner.replace(/<[^>]+>/g, "")).trim();
    if (!/^https?:\/\//i.test(target)) return visible;
    // Texto do link já é o próprio endereço (às vezes cortado com "..."): fica só o endereço
    const bare = (url: string) => url.replace(/^https?:\/\//i, "").replace(/…$|\.\.\.$/, "");
    if (!visible || target.replace(/^https?:\/\//i, "").startsWith(bare(visible))) return ` ${target} `;
    return `${visible} ${target} `;
  });

  return decodeEntities(withLinks.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""))
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Posts da página de prévia, do mais antigo para o mais novo. O canal vem da própria página
 * (t.me/s/promobit abre "ofertasdecomputador"); post de outro canal no meio fica de fora.
 */
export function parsePreviewPosts(html: string): TelegramPost[] {
  const posts: TelegramPost[] = [];
  let pageChannel = "";

  for (const block of html.split(/<div class="tgme_widget_message_wrap/).slice(1)) {
    const ref = block.match(/data-post="([A-Za-z0-9_]+)\/(\d+)"/);
    if (!ref) continue;
    pageChannel ||= ref[1]!.toLowerCase();
    if (ref[1]!.toLowerCase() !== pageChannel) continue;

    const id = Number(ref[2]);
    if (!Number.isSafeInteger(id) || id <= 0) continue;

    // Texto do próprio post (a citação de resposta usa outra classe e fica de fora)
    const textHtml = block.match(/<div class="tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
    const text = htmlToText(textHtml);
    if (!text) continue;

    const photo = decodeEntities(block.match(/tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/)?.[1] ?? "");
    const date = block.match(/<time[^>]*datetime="([^"]+)"/)?.[1] ?? "";

    posts.push({
      id,
      text,
      photo: /^https:\/\//i.test(photo) ? photo : null,
      date: Number.isNaN(Date.parse(date)) ? null : date,
    });
  }

  return posts.sort((a, b) => a.id - b.id);
}
