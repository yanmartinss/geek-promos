import { describe, expect, it } from "vitest";

import { htmlToText, parsePreviewPosts, telegramChannelFrom } from "./telegram-preview.js";

/** Um post no mesmo formato da prévia pública (https://t.me/s/<canal>). */
function post(id: number, textHtml: string, extra = "", channel = "ofertas_br"): string {
  return `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-post="${channel}/${id}" data-view="x">
${extra}
<div class="tgme_widget_message_text js-message_text" dir="auto">${textHtml}</div>
<div class="tgme_widget_message_footer"><a class="tgme_widget_message_date" href="https://t.me/${channel}/${id}"><time datetime="2026-12-03T20:00:0${id % 10}+00:00" class="time">20:00</time></a></div>
</div></div>`;
}

describe("telegramChannelFrom", () => {
  it.each(["https://t.me/ofertas_br", "t.me/s/ofertas_br", "https://telegram.me/ofertas_br/123", "@ofertas_br", "ofertas_br"])(
    "reads the channel from %s",
    (value) => {
      expect(telegramChannelFrom(value)).toBe("ofertas_br");
    },
  );

  it.each(["https://t.me/+AbCdEfGh", "https://t.me/joinchat/AbCdEf", "https://t.me.evil.com/ofertas_br", "https://www.promobit.com.br/", ""])(
    "rejects private group or other site %s",
    (value) => {
      expect(telegramChannelFrom(value)).toBeNull();
    },
  );
});

describe("parsePreviewPosts", () => {
  it("reads posts oldest first, with text, real link, photo and date", () => {
    const html = `<html><body><section class="tgme_channel_history">
${post(
  42,
  '🔥 <b>Fone Bluetooth XYZ</b><br/><br/>De R$ 199,90 por <b>R$ 99,90</b><br/>🛒 <a href="https://amzn.to/3abcDEF" target="_blank" rel="noopener">https://amzn.to/3abcDEF</a>',
  `<a class="tgme_widget_message_photo_wrap 1 2" href="https://t.me/ofertas_br/42" style="width:800px;background-image:url('https://cdn4.telesco.pe/file/foto42.jpg')"></a>`,
)}
${post(41, 'Cupom <code>MELI20</code> &amp; frete grátis<br/><a href="https://mercadolivre.com/sec/1a2b3c">Pegar oferta</a>')}
${post(43, "")}
</section></body></html>`;

    const posts = parsePreviewPosts(html);

    expect(posts.map((p) => p.id)).toEqual([41, 42]);
    expect(posts[0]!.text).toBe("Cupom MELI20 & frete grátis\nPegar oferta https://mercadolivre.com/sec/1a2b3c");
    expect(posts[1]!.text).toBe("🔥 Fone Bluetooth XYZ\n\nDe R$ 199,90 por R$ 99,90\n🛒 https://amzn.to/3abcDEF");
    expect(posts[1]!.photo).toBe("https://cdn4.telesco.pe/file/foto42.jpg");
    expect(posts[1]!.date).toBe("2026-12-03T20:00:02+00:00");
    expect(posts[0]!.photo).toBeNull();
  });

  it("takes the channel from the page even if it differs from the typed name", () => {
    expect(parsePreviewPosts(post(7, "R$ 10,00 https://amzn.to/x", "", "NomeAtual_do_Canal")).map((p) => p.id)).toEqual([7]);
  });

  it("drops a post from another channel in the middle of the page", () => {
    const html = post(7, "R$ 10,00 https://amzn.to/x") + post(8, "R$ 20,00 https://amzn.to/y", "", "outro_canal");
    expect(parsePreviewPosts(html).map((p) => p.id)).toEqual([7]);
  });
});

describe("htmlToText", () => {
  it("expands a link truncated with an ellipsis to the full address", () => {
    expect(htmlToText('<a href="https://www.amazon.com.br/dp/B0ABCDEF12?tag=x">www.amazon.com.br/dp/B0AB…</a>')).toBe(
      "https://www.amazon.com.br/dp/B0ABCDEF12?tag=x",
    );
  });

  it("keeps only the text of a non-http link", () => {
    expect(htmlToText('Fale com <a href="tg://resolve?domain=x">o suporte</a>')).toBe("Fale com o suporte");
  });
});
