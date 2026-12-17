import { describe, expect, it } from "vitest";

import { classifyNiches, withTitleNiches } from "./niche-repository.js";
import { CATCH_ALL_FILTER, CATCH_ALL_SLUG, NICHE_CATALOG, wordsToTitleFilter } from "./catalog.js";

const catalog = [
  ...NICHE_CATALOG.map((niche) => ({ slug: niche.slug, titleFilter: wordsToTitleFilter(niche.words, niche.exclude) })),
];

describe("wordsToTitleFilter", () => {
  const filter = (words: string[], title: string) => classifyNiches(title, [{ slug: "x", titleFilter: wordsToTitleFilter(words) }]).length > 0;

  it("matches word starts, so plurals and variants pass", () => {
    expect(filter(["game"], "Headset Gamer HyperX")).toBe(true);
    expect(filter(["game"], "Megagame")).toBe(false);
  });

  it("exclude words take the offer out of the niche", () => {
    const games = catalog.filter((n) => n.slug === "games");
    expect(classifyNiches("Kit Jogo De Mantimento 5 Peças Potes - Oliplast", games)).toEqual([]);
    expect(classifyNiches("Jogo de Panelas Tramontina 5 Peças", games)).toEqual([]);
    expect(classifyNiches("Jogo Mario Kart World - Switch 2", games)).toEqual(["games"]);
    expect(classifyNiches("Console PlayStation 5 Slim", games)).toEqual(["games"]);
  });

  it("games skips food and drinks branded for gamers", () => {
    const games = catalog.filter((n) => n.slug === "games");
    expect(classifyNiches("Chiclete Trident X Gamers Acid Berry - Caixa Com 6 Unid De 48,3g", games)).toEqual([]);
    expect(classifyNiches("Energético Gamer Lata 473ml", games)).toEqual([]);
    expect(classifyNiches("Headset Gamer HyperX Cloud", games)).toEqual(["games"]);
  });

  it("pet skips food and objects named after animals", () => {
    const pet = catalog.filter((n) => n.slug === "pet");
    expect(classifyNiches("Achocolatado Em Cápsula Nescafé Dolce Gusto Kopenhagen Língua De Gato 10 Cápsulas", pet)).toEqual([]);
    expect(classifyNiches("Máquina de Cachorro-Quente Elétrica", pet)).toEqual([]);
    expect(classifyNiches("Ração Golden Formula Gatos Castrados 10kg", pet)).toEqual(["pet"]);
    expect(classifyNiches("Arranhador para Gato com Toca", pet)).toEqual(["pet"]);
  });

  it("'!' only matches the whole word", () => {
    expect(filter(["pet!"], "Comedouro Pet Inox")).toBe(true);
    expect(filter(["pet!"], "Peteca de Praia")).toBe(false);
  });

  it("ignores accents and case, and spaces match hyphens", () => {
    expect(filter(["fogao"], "FOGÃO 4 Bocas")).toBe(true);
    expect(filter(["placa de video"], "Placa-de-Vídeo RTX 4060")).toBe(true);
  });

  it("escapes regex characters in words", () => {
    expect(filter(["black+decker"], "Furadeira Black+Decker 500W")).toBe(true);
    expect(filter(["black+decker"], "Blackkdecker")).toBe(false);
  });
});

describe("catalog classification", () => {
  it.each([
    ["Air Fryer Mondial 4L", "casa"],
    ["Ração Golden Cães Adultos 15kg", "pet"],
    ["Whey Protein Growth 1kg", "fitness"],
    ["Smartphone Motorola Moto G85 256GB", "celulares"],
    ["Console PlayStation 5 Slim", "games"],
    ["Furadeira de Impacto Bosch", "ferramentas"],
  ])("%s → %s", (title, slug) => {
    expect(classifyNiches(title, catalog)).toContain(slug);
  });

  it.each([
    "Box Especial de Colecionador Jogos Vorazes - Edição de Luxo",
    "O Jardim Secreto - Edição Ilustrada",
    "As aventuras do Capitão Cueca – Vol. 1 em cores!",
    "Livro O Homem-Cão",
  ])("book titles stay out of the catalog: %s", (title) => {
    expect(classifyNiches(title, catalog)).toEqual([]);
  });

  it("an offer found by a niche keeps it and joins the catch-all, without title reclassification", () => {
    const niches = [{ slug: CATCH_ALL_SLUG, titleFilter: CATCH_ALL_FILTER }, ...catalog];
    expect(withTitleNiches(["pet"], "Jogos Vorazes", niches)).toEqual(["pet", CATCH_ALL_SLUG]);
    expect(withTitleNiches(["pet"], "Jogos Vorazes", catalog)).toEqual(["pet"]);
  });

  it("books found by the geek niche stay out of the catch-all (they have their own channel)", () => {
    const niches = [{ slug: CATCH_ALL_SLUG, titleFilter: CATCH_ALL_FILTER }, ...catalog];
    expect(withTitleNiches(["geek"], "Dark Agnes e Outras Histórias", niches)).toEqual(["geek"]);
    expect(withTitleNiches([], "Livro Dark Agnes - Edição de Luxo", niches)).toEqual([]);
    expect(withTitleNiches([], "Air Fryer Mondial 4L", niches)).toEqual([CATCH_ALL_SLUG, "casa"]);
    const withGeek = [...niches, { slug: "geek", titleFilter: "graphic novel" }];
    expect(withTitleNiches([], "Mundo Sem Fim (Graphic novel)", withGeek)).toEqual(["geek"]);
  });

  it("an offer from a source without niche is classified by title, catch-all included", () => {
    const niches = [{ slug: CATCH_ALL_SLUG, titleFilter: CATCH_ALL_FILTER }, ...catalog];
    expect(withTitleNiches([], "Ração Golden Cães 15kg", niches)).toEqual([CATCH_ALL_SLUG, "pet"]);
  });
});
