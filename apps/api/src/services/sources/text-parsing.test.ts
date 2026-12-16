import { describe, expect, it } from "vitest";

import { cleanTitle, extractCoupon, extractTitle, extractUrls, looksLikeCouponCode, parsePrices } from "./text-parsing.js";

/** [mensagem, preço, preço antigo] — casos portados de tests/preco.test.mjs do pega-oferta. */
const PRICE_CASES: [string, number, number | null][] = [
  // parcela não é preço
  ["R$ 199,90 ou 10x de R$ 19,99", 199.9, null],
  ["De R$ 299,90 por R$ 199,90", 199.9, 299.9],

  // "frete grátis" não leva o preço junto
  ["Frete grátis por R$ 99,90", 99.9, null],
  ["Frete grátis! Apenas R$ 49,90", 49.9, null],
  ["De R$ 199,90 com frete grátis por R$ 99,90", 99.9, 199.9],
  ["Fone R$ 99,90 frete grátis", 99.9, null],

  // valor colado no frete continua sendo frete
  ["Fone R$ 99,90 + frete R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete: R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete de R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete - R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete fixo R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete sai por R$ 12,00", 99.9, null],

  // palavras entre "frete" e o valor
  ["Fone R$ 99,90 + frete a partir de R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 (frete para SP R$ 15,00)", 99.9, null],
  ["Fone R$ 99,90 + frete por R$ 12,00", 99.9, null],

  // preço na linha de baixo
  ["Fone com frete\nR$ 99,90", 99.9, null],
  ["Fone com frete grátis\nR$ 99,90", 99.9, null],

  // pontuação ou frete incluso no meio: o valor é o preço
  ["Frete rápido, por apenas R$ 99,90", 99.9, null],
  ["Fone com frete incluso R$ 99,90", 99.9, null],
  ["Frete grátis | Fone R$ 79,90", 79.9, null],

  // mínimo de compra do frete grátis não é preço
  ["Fone R$ 59,90 (frete grátis acima de R$ 79)", 59.9, null],

  // tipo de frete + "por" é o preço, não o frete
  ["Fone com frete Full por R$ 99,90", 99.9, null],
  ["Fone com frete Prime por R$ 99,90", 99.9, null],
  ["Fone com frete rápido por R$ 99,90", 99.9, null],
  ["Fone com frete FULL por R$ 99,90", 99.9, null],
  ["Fone com frete Full por apenas R$ 99,90", 99.9, null],
  ["Fone com frete Full por: R$ 99,90", 99.9, null],
  ["Fone com frete Full agora R$ 99,90", 99.9, null],
  ["Fone com frete expresso só R$ 99,90", 99.9, null],
  ["Fone com frete Full hoje por R$ 99,90", 99.9, null],
  ["Fone com frete Full por R$ 99,90 (10x de R$ 9,99)", 99.9, null],
  ["Fone com frete Full de R$ 149,90 por R$ 99,90", 99.9, 149.9],
  ["Fone com frete Full de ~R$ 149,90~ por *R$ 99,90*", 99.9, 149.9],
  ["Fone R$ 99,90 frete de R$ 12,00 para todo o Brasil", 99.9, null],
  ["De R$ 149,90 por R$ 99,90 com frete Prime", 99.9, 149.9],
  ["Fone com frete rápido por R$ 99,90 + frete R$ 12,00", 99.9, null],
  ["Fone com frete Prime por R$ 1.299,90", 1299.9, null],

  // mais de 4 palavras ou ":" entre "frete" e o valor do frete
  ["Fone R$ 99,90 + frete para o Rio de Janeiro R$ 15,00", 99.9, null],
  ["Fone R$ 99,90, frete para SP: a partir de R$ 15,00", 99.9, null],
  ["Fone R$ 99,90 + frete para o interior de São Paulo: R$ 15,00", 99.9, null],
  ["Fone R$ 99,90 + frete para Rio de Janeiro e Minas Gerais R$ 15,00", 99.9, null],
  ["Fone R$ 99,90 + frete p/ RJ - a partir de R$ 15,00", 99.9, null],
  ["Fone R$ 99,90 + frete para SP – R$ 15,00", 99.9, null],
  ["Fone R$ 99,90\nfrete para o Rio de Janeiro R$ 15,00", 99.9, null],
  ["De R$ 199,90 por R$ 99,90 + frete para o Rio de Janeiro R$ 15,00", 99.9, 199.9],
  ["Fone R$ 99,90 ou 10x de R$ 9,99 + frete para SP: a partir de R$ 15,00", 99.9, null],
  ["Fone R$ 1.299,90 + frete para o Rio de Janeiro R$ 15,00", 1299.9, null],
  ["Fone R$ 99,90 + frete para o interior de São Paulo a partir de R$ 15,00", 99.9, null],

  // frete com verbo continua sendo frete
  ["Fone R$ 99,90 frete sai por apenas R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete fica por R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 frete custa R$ 12,00", 99.9, null],
  ["Fone R$ 99,90 + frete por apenas R$ 12,00", 99.9, null],

  // só tem o valor que parecia frete: ele é o preço (melhor que perder a oferta)
  ["Fone com frete para todo o Brasil R$ 99,90", 99.9, null],
  ["Fone com frete Full para todo o Brasil por R$ 99,90", 99.9, null],

  // sem valor nenhum continua sem preço
  ["Fone com frete Full, corre!", 0, null],
];

describe("parsePrices", () => {
  it.each(PRICE_CASES)("%j → %s (antes %s)", (message, price, oldPrice) => {
    expect(parsePrices(message)).toEqual({ price, oldPrice });
  });

  it("ignores an implausible >90% 'discount' between unrelated values", () => {
    expect(parsePrices("Livro R$ 9,90 — coleção completa R$ 999,90")).toEqual({ price: 9.9, oldPrice: null });
  });
});

describe("extractCoupon", () => {
  it.each([
    ["Use o cupom MELI20 no carrinho", "MELI20"],
    ["Cupom: `LIVROS15`", "LIVROS15"],
    ["🏷️ GEEK10 aplicado", "GEEK10"],
    ["código promocional VALE10 hoje", "VALE10"],
  ])("finds the code in %j", (text, code) => {
    expect(extractCoupon(text)).toBe(code);
  });

  it.each(["use o cupom abaixo", "Cupom exclusivo no app", "sem cupom nenhum", "https://x.com/?cupom=ABC123"])(
    "finds nothing in %j",
    (text) => {
      expect(extractCoupon(text)).toBeNull();
    },
  );
});

describe("looksLikeCouponCode", () => {
  it("accepts uppercase or digit-bearing codes, rejects common words", () => {
    expect(looksLikeCouponCode("MELI20")).toBe(true);
    expect(looksLikeCouponCode("abc12")).toBe(true);
    expect(looksLikeCouponCode("abaixo")).toBe(false);
    expect(looksLikeCouponCode("FRETE")).toBe(false);
    expect(looksLikeCouponCode("X1")).toBe(false);
  });
});

describe("extractUrls", () => {
  it("returns offer links in order, dropping group invites and social links", () => {
    const text = "Entre no grupo https://chat.whatsapp.com/abc\n🛒 https://amzn.to/3abc!\nmais: meli.la/1XyZ, t.me/canal";
    expect(extractUrls(text)).toEqual(["https://amzn.to/3abc", "https://meli.la/1XyZ"]);
  });

  it("does not duplicate a link written with and without scheme", () => {
    expect(extractUrls("https://amzn.to/x https://amzn.to/x")).toEqual(["https://amzn.to/x"]);
  });
});

describe("extractTitle / cleanTitle", () => {
  it("skips price and link lines and strips emoji/markdown", () => {
    const text = "🔥 *Box Senhor dos Anéis - Capa Dura* 🔥\nDe R$ 299,90 por R$ 149,90\nCupom: TOLKIEN10\nhttps://amzn.to/x";
    expect(extractTitle(text)).toBe("Box Senhor dos Anéis - Capa Dura");
  });

  it("cuts a price glued to the end of the title line", () => {
    expect(extractTitle("Kindle Paperwhite R$ 699,00\nhttps://amzn.to/x")).toBe("Kindle Paperwhite");
  });

  it("normalizes ALL CAPS titles", () => {
    expect(extractTitle("LIVRO DUNA EDIÇÃO DE LUXO")).toBe("Livro duna edição de luxo");
  });

  it("returns null when there is no product-like line", () => {
    expect(extractTitle("R$ 10,00\nhttps://amzn.to/x")).toBeNull();
  });

  it("cleanTitle trims decorative punctuation", () => {
    expect(cleanTitle("• _Funko Pop Gandalf_ |")).toBe("Funko Pop Gandalf");
  });
});
