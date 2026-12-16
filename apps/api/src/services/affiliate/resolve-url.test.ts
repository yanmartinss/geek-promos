import { describe, expect, it } from "vitest";

import {
  nextHopInHtml,
  productFromMercadoLivreShowcase,
  resolveUrl,
  singleProductInHtml,
  type PageOpener,
  type PageResponse,
} from "./resolve-url.js";

/** Opener falso: mapa URL → resposta; qualquer outra URL falha como erro de rede. */
function fakeOpener(pages: Record<string, Partial<PageResponse>>): PageOpener & { calls: string[] } {
  const calls: string[] = [];
  const open = async (url: string) => {
    calls.push(url);
    const page = pages[url];
    return page ? { status: 200, location: "", html: "", ...page } : null;
  };
  return Object.assign(open, { calls });
}

describe("resolveUrl", () => {
  it("follows 3xx hops until it reaches the store", async () => {
    const open = fakeOpener({
      "https://amzn.to/abc": { status: 301, location: "https://www.amazon.com.br/dp/B0C1D2E3F4?tag=outro-20" },
    });
    expect(await resolveUrl("https://amzn.to/abc", open)).toBe("https://www.amazon.com.br/dp/B0C1D2E3F4?tag=outro-20");
  });

  it("does not fetch a link that is already a store page", async () => {
    const open = fakeOpener({});
    await resolveUrl("https://www.amazon.com.br/dp/B0C1D2E3F4", open);
    expect(open.calls).toEqual([]);
  });

  it("follows relative Location headers", async () => {
    const open = fakeOpener({
      "https://bit.ly/x": { status: 302, location: "https://meli.la/y" },
      "https://meli.la/y": { status: 302, location: "/MLB-123456789-livro" },
    });
    // meli.la/MLB-... não é loja; sem mais páginas, para no último endereço
    expect(await resolveUrl("https://bit.ly/x", open)).toBe("https://meli.la/MLB-123456789-livro");
  });

  it("follows a meta refresh in an intermediate page", async () => {
    const open = fakeOpener({
      "https://encurta.dor/a": {
        html: `<meta http-equiv="refresh" content="0;url=https://produto.mercadolivre.com.br/MLB-123456789-x">`,
      },
    });
    expect(await resolveUrl("https://encurta.dor/a", open)).toBe("https://produto.mercadolivre.com.br/MLB-123456789-x");
  });

  it("extracts the featured product from someone else's ML showcase", async () => {
    const open = fakeOpener({
      "https://meli.la/z": { status: 302, location: "https://www.mercadolivre.com.br/social/fulano?matt_tool=1" },
      "https://www.mercadolivre.com.br/social/fulano?matt_tool=1": {
        html: `{"id":"card-featured","url":"https:\\u002F\\u002Fwww.mercadolivre.com.br\\u002Flivro\\u002Fp\\u002FMLB12345678"}`,
      },
    });
    expect(await resolveUrl("https://meli.la/z", open)).toBe("https://www.mercadolivre.com.br/livro/p/MLB12345678");
  });

  it("stops on redirect loops", async () => {
    const open = fakeOpener({
      "https://a.example/1": { status: 302, location: "https://a.example/2" },
      "https://a.example/2": { status: 302, location: "https://a.example/1" },
    });
    expect(await resolveUrl("https://a.example/1", open)).toBe("https://a.example/1");
  });

  it("returns non-http input untouched", async () => {
    expect(await resolveUrl("amazon.com.br/dp/X", fakeOpener({}))).toBe("amazon.com.br/dp/X");
  });
});

describe("nextHopInHtml", () => {
  it("reads a JS location redirect", () => {
    expect(nextHopInHtml(`<script>window.location.href = "https://shopee.com.br/x-i.1.2"</script>`, "https://a.b/")).toBe(
      "https://shopee.com.br/x-i.1.2",
    );
  });

  it("only follows canonical when it points to a store", () => {
    expect(nextHopInHtml(`<link rel="canonical" href="https://blog.example/post">`, "https://a.b/")).toBeNull();
    expect(nextHopInHtml(`<link rel="canonical" href="https://www.amazon.com.br/dp/B0C1D2E3F4">`, "https://a.b/")).toBe(
      "https://www.amazon.com.br/dp/B0C1D2E3F4",
    );
  });
});

describe("singleProductInHtml", () => {
  it("picks the only product on the page", () => {
    const html = `<a href="https://www.amazon.com.br/Livro/dp/B0C1D2E3F4?tag=x">comprar</a><a href="https://www.amazon.com.br/dp/B0C1D2E3F4">de novo</a>`;
    expect(singleProductInHtml(html)).toBe("https://www.amazon.com.br/dp/B0C1D2E3F4");
  });

  it("refuses to guess when there are several products", () => {
    const html = `https://www.amazon.com.br/dp/B0C1D2E3F4 https://www.amazon.com.br/dp/B0ZZZZZZZZ`;
    expect(singleProductInHtml(html)).toBeNull();
  });
});

describe("productFromMercadoLivreShowcase", () => {
  it("returns null without the featured card instead of guessing from the carousel", () => {
    expect(productFromMercadoLivreShowcase(`"url":"https://www.mercadolivre.com.br/x/p/MLB12345678"`)).toBeNull();
  });
});
