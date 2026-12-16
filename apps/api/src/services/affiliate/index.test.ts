import { describe, expect, it, vi } from "vitest";

vi.mock("../../config.js", () => ({ config: { affiliate: null } }));

const { toAffiliateLink } = await import("./index.js");
import type { PageOpener } from "./resolve-url.js";
import type { AffiliateTags } from "./tags.js";

const tags: AffiliateTags = {
  amazonTag: "meutag-20",
  mercadoLivre: { word: "meuusuario", tool: "12345678" },
  shopeeId: null,
  shopeeApi: null,
  aliexpressKey: null,
};

const redirects =
  (map: Record<string, string>): PageOpener =>
  async (url) =>
    map[url] ? { status: 301, location: map[url]!, html: "" } : null;

describe("toAffiliateLink", () => {
  it("turns another affiliate's amzn.to link into our clean tagged link", async () => {
    const result = await toAffiliateLink("https://amzn.to/abc", {
      tags,
      open: redirects({ "https://amzn.to/abc": "https://www.amazon.com.br/Livro/dp/B0C1D2E3F4?tag=outro-20&linkCode=x" }),
    });

    expect(result).toEqual({
      ok: true,
      store: "AMAZON",
      externalId: "B0C1D2E3F4",
      productUrl: "https://www.amazon.com.br/Livro/dp/B0C1D2E3F4",
      affiliateUrl: "https://www.amazon.com.br/dp/B0C1D2E3F4?tag=meutag-20",
    });
  });

  it("turns a meli.la link into a Mercado Livre link with our matt params", async () => {
    const result = await toAffiliateLink("https://meli.la/x", {
      tags,
      open: redirects({ "https://meli.la/x": "https://produto.mercadolivre.com.br/MLB-123456789-livro?matt_word=outro&matt_tool=9" }),
    });

    expect(result.ok && result.externalId).toBe("MLB123456789");
    expect(result.ok && new URL(result.affiliateUrl).searchParams.get("matt_word")).toBe("meuusuario");
  });

  it("rejects a link that never reaches an official store", async () => {
    const result = await toAffiliateLink("https://bit.ly/x", { tags, open: redirects({ "https://bit.ly/x": "https://amazon.zz/dp/B0C1D2E3F4" }) });
    expect(result).toEqual({ ok: false, reason: expect.stringMatching(/^Sem link oficial de loja/) });
  });

  it("rejects a store page that is not a product", async () => {
    const result = await toAffiliateLink("https://www.amazon.com.br/s?k=livro", { tags, open: redirects({}) });
    expect(result).toEqual({ ok: false, reason: "Link da AMAZON não é página de produto" });
  });

  it("rejects a store without a configured account", async () => {
    const result = await toAffiliateLink("https://shopee.com.br/Livro-i.1.2", { tags, open: redirects({}) });
    expect(result).toEqual({ ok: false, reason: "Sem conta de afiliado configurada para SHOPEE" });
  });
});
