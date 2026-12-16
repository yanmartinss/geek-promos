import { describe, expect, it } from "vitest";

import { applyTags, hasOwnTag, stripForeignParams, type AffiliateTags } from "./tags.js";

const TAGS: AffiliateTags = {
  amazonTag: "meutag-20",
  mercadoLivre: { word: "meuusuario", tool: "12345678" },
  shopeeId: "999",
  shopeeApi: null,
  aliexpressKey: "minhachave",
};

const NO_TAGS: AffiliateTags = { amazonTag: null, mercadoLivre: null, shopeeId: null, shopeeApi: null, aliexpressKey: null };

describe("stripForeignParams", () => {
  it("removes other affiliates' tracking but keeps product params", () => {
    const url = stripForeignParams("https://www.amazon.com.br/dp/B0C1D2E3F4?tag=outro-20&linkCode=ll1&th=1&utm_source=x");
    expect(url).toBe("https://www.amazon.com.br/dp/B0C1D2E3F4?th=1");
  });
});

describe("applyTags", () => {
  it("rewrites another affiliate's Amazon link to a clean /dp link with our tag", () => {
    const tagged = applyTags("https://www.amazon.com.br/Livro-X/dp/B0C1D2E3F4?tag=outro-20&ascsubtag=abc", TAGS);
    expect(tagged).toEqual({ store: "AMAZON", url: "https://www.amazon.com.br/dp/B0C1D2E3F4?tag=meutag-20" });
  });

  it("replaces another affiliate's matt_word/matt_tool on Mercado Livre", () => {
    const tagged = applyTags("https://produto.mercadolivre.com.br/MLB-123456789-x?matt_word=outro&matt_tool=1", TAGS);
    const url = new URL(tagged!.url);
    expect(url.searchParams.get("matt_word")).toBe("meuusuario");
    expect(url.searchParams.get("matt_tool")).toBe("12345678");
  });

  it("applies the Shopee utm fallback", () => {
    const url = new URL(applyTags("https://shopee.com.br/Livro-i.1.2?mmp_pid=outro", TAGS)!.url);
    expect(url.searchParams.get("utm_source")).toBe("an_999");
    expect(url.searchParams.get("mmp_pid")).toBeNull();
  });

  it("builds the AliExpress deep link to the clean product", () => {
    const tagged = applyTags("https://pt.aliexpress.com/item/1005001.html?aff_fcid=outro", TAGS);
    expect(tagged!.url).toBe(
      "https://s.click.aliexpress.com/deep_link.htm?aff_short_key=minhachave&dl_target_url=https%3A%2F%2Fpt.aliexpress.com%2Fitem%2F1005001.html",
    );
  });

  it("returns null for a store without a configured account", () => {
    expect(applyTags("https://www.amazon.com.br/dp/B0C1D2E3F4", NO_TAGS)).toBeNull();
    expect(applyTags("https://shopee.com.br/Livro-i.1.2", NO_TAGS)).toBeNull();
  });

  it("returns null for an unknown store", () => {
    expect(applyTags("https://www.kabum.com.br/produto/1", TAGS)).toBeNull();
  });
});

describe("hasOwnTag", () => {
  it("accepts every link produced by applyTags", () => {
    for (const url of [
      "https://www.amazon.com.br/dp/B0C1D2E3F4",
      "https://produto.mercadolivre.com.br/MLB-123456789-x",
      "https://shopee.com.br/Livro-i.1.2",
      "https://pt.aliexpress.com/item/1005001.html",
    ]) {
      expect(hasOwnTag(applyTags(url, TAGS)!.url, TAGS)).toBe(true);
    }
  });

  it("rejects someone else's tag", () => {
    expect(hasOwnTag("https://www.amazon.com.br/dp/B0C1D2E3F4?tag=outro-20", TAGS)).toBe(false);
    expect(hasOwnTag("https://produto.mercadolivre.com.br/MLB-1?matt_word=meuusuario&matt_tool=1", TAGS)).toBe(false);
  });

  it("only accepts s.shopee short links when the Shopee API is configured", () => {
    expect(hasOwnTag("https://s.shopee.com.br/abc", TAGS)).toBe(false);
    expect(hasOwnTag("https://s.shopee.com.br/abc", { ...TAGS, shopeeApi: { appId: "1", secret: "s" } })).toBe(true);
  });

  it("rejects links of unknown stores and garbage", () => {
    expect(hasOwnTag("https://bit.ly/abc", TAGS)).toBe(false);
    expect(hasOwnTag("nope", TAGS)).toBe(false);
  });
});
