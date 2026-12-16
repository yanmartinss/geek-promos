import { describe, expect, it } from "vitest";

import { detectStore, extractStoreProductId, reachedStore } from "./stores.js";

describe("detectStore", () => {
  it.each([
    ["https://www.amazon.com.br/dp/B0C1D2E3F4", "AMAZON"],
    ["https://amzn.to/3abcd", "AMAZON"],
    ["https://a.co/d/xyz", "AMAZON"],
    ["https://produto.mercadolivre.com.br/MLB-123456789-x", "MERCADO_LIVRE"],
    ["https://meli.la/1AbCd", "MERCADO_LIVRE"],
    ["https://shopee.com.br/Produto-i.123.456", "SHOPEE"],
    ["https://s.shopee.com.br/abc", "SHOPEE"],
    ["https://pt.aliexpress.com/item/1005001.html", "ALIEXPRESS"],
  ])("%s → %s", (url, store) => {
    expect(detectStore(url)).toBe(store);
  });

  it.each(["https://amazon.zz/dp/B0C1D2E3F4", "https://amazon.com.br.evil.com/dp/X", "https://bit.ly/abc", "not a url"])(
    "rejects lookalike or unknown domain %s",
    (url) => {
      expect(detectStore(url)).toBeNull();
    },
  );
});

describe("reachedStore", () => {
  it("accepts a product page on an official domain", () => {
    expect(reachedStore("https://www.amazon.com.br/dp/B0C1D2E3F4")).toBe(true);
  });

  it.each([
    "https://amzn.to/3abcd",
    "https://s.shopee.com.br/abc",
    "https://a.aliexpress.com/_c3SqOhkr",
    "https://www.mercadolivre.com.br/social/perfil?matt_tool=1",
    "https://www.mercadolivre.com.br/sec/abc",
    "https://shopee.com.br/unsupported.html",
    "https://www.amazon.com.br/ap/signin",
  ])("does not stop at shortener/showcase/error page %s", (url) => {
    expect(reachedStore(url)).toBe(false);
  });
});

describe("extractStoreProductId", () => {
  it("extracts ids in the same format the scrapers use", () => {
    expect(extractStoreProductId("https://www.amazon.com.br/Livro/dp/b0c1d2e3f4?ref=x", "AMAZON")).toBe("B0C1D2E3F4");
    expect(extractStoreProductId("https://produto.mercadolivre.com.br/MLB-123456789-livro", "MERCADO_LIVRE")).toBe("MLB123456789");
    expect(extractStoreProductId("https://shopee.com.br/Livro-i.111.222", "SHOPEE")).toBe("111.222");
    expect(extractStoreProductId("https://pt.aliexpress.com/item/1005001234.html", "ALIEXPRESS")).toBe("1005001234");
  });

  it("returns null when the URL is not a product page", () => {
    expect(extractStoreProductId("https://www.amazon.com.br/s?k=livro", "AMAZON")).toBeNull();
  });
});
