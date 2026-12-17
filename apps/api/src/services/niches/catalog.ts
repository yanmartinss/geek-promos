/**
 * Catálogo de nichos (portado do `nichos.ts` do pega-oferta). Usado pelo seed para criar os nichos
 * e as páginas do Promobit de cada um — depois disso tudo vive no banco e pode ser editado lá.
 *
 * Palavras: com "!" no fim só casa a palavra inteira ("pet!" não pega "peteca"); sem "!", casa o
 * começo da palavra ("game" pega "gamer" e "games"). Sem acento: o título é comparado sem acento.
 */

export interface CatalogNiche {
  slug: string;
  name: string;
  words: string[];
  /**
   * Buscas na Amazon/ML (poucas: cada uma alonga a rodada e o ML bloqueia busca demais). Só para
   * nichos cujas páginas do Promobit não bastam.
   */
  keywords?: string[];
  /** Palavras (mesmo formato) que tiram a oferta do nicho, mesmo casando com `words`. */
  exclude?: string[];
  /** Slugs de categoria do Promobit (promobit.com.br/promocoes/<slug>/). */
  promobit: { slug: string; name: string }[];
}

/** Nicho que recebe toda oferta, de qualquer fonte — para um canal "ofertas do dia"… */
export const CATCH_ALL_SLUG = "geral";
/** …menos livros, que têm canal próprio: o que o nicho geek acha não entra no geral. */
export const CATCH_ALL_SKIPS = ["geek"];

export const NICHE_CATALOG: CatalogNiche[] = [
  {
    slug: "tech",
    name: "Tech & Informática",
    words: [
      "notebook", "pc!", "computador", "monitor", "ssd", "hd!", "placa de video", "placa mae", "processador",
      "ryzen", "intel", "memoria ram", "teclado", "mouse", "webcam", "roteador", "impressora", "fone",
      "headset", "earbud", "caixa de som", "soundbar", "tv!", "smart tv", "televis", "tablet", "ipad",
      "kindle", "smartwatch", "smartband", "apple watch", "carregador", "power bank", "cabo usb",
      "filtro de linha", "alexa", "echo dot", "projetor", "camera", "drone", "pendrive", "cartao de memoria",
      "water cooler", "gabinete", "fonte atx", "nobreak", "airpods", "jbl",
    ],
    keywords: ["ssd", "monitor gamer", "fone bluetooth", "smartwatch", "headset gamer"],
    promobit: [
      { slug: "informatica", name: "Informática" },
      { slug: "eletronicos-audio-e-video", name: "Eletrônicos, Áudio e Vídeo" },
    ],
  },
  {
    slug: "celulares",
    name: "Celulares",
    words: [
      "celular", "smartphone", "iphone", "galaxy", "motorola", "moto g", "xiaomi", "redmi", "poco!",
      "realme", "capinha", "capa para celular", "pelicula",
    ],
    keywords: ["smartphone"],
    promobit: [{ slug: "smartphones-tablets-e-telefones", name: "Celulares e Tablets" }],
  },
  {
    slug: "games",
    name: "Games",
    words: [
      "game", "playstation", "ps4!", "ps5!", "xbox", "nintendo", "switch!", "console", "dualsense",
      "controle sem fio", "joystick", "steam", "jogo!", "jogos!",
    ],
    // "Jogo de panelas/cama/mantimentos/tabuleiro" é conjunto, não videogame; comida/bebida "gamer"
    // (chiclete Trident Gamers, energético) também não.
    exclude: [
      "jogo de!", "jogos de!", "chiclete", "goma de mascar", "trident", "bala!", "balas!", "pirulito", "chocolate",
      "biscoito", "salgadinho", "energetico", "refrigerante", "bebida",
    ],
    promobit: [{ slug: "games", name: "Games e Consoles" }],
  },
  {
    slug: "casa",
    name: "Casa & Cozinha",
    words: [
      "airfryer", "air fryer", "fritadeira", "cafeteira", "liquidificador", "batedeira", "panela", "frigideira",
      "micro-ondas", "microondas", "geladeira", "refrigerador", "fogao", "cooktop", "forno", "aspirador",
      "robo aspirador", "ventilador", "ar condicionado", "ar-condicionado", "maquina de lavar", "lava e seca",
      "lava-louca", "jogo de cama", "lencol", "toalha", "travesseiro", "edredom", "colchao", "sofa", "cadeira",
      "mesa!", "tapete", "cortina", "luminaria", "faqueiro", "talheres", "pote", "garrafa termica", "chaleira",
      "sanduicheira", "mixer", "purificador", "ferro de passar",
    ],
    promobit: [
      { slug: "eletrodomesticos", name: "Eletrodomésticos" },
      { slug: "eletroportateis", name: "Eletroportáteis" },
      { slug: "utensilios-domesticos", name: "Utensílios Domésticos" },
      { slug: "cama-mesa-e-banho", name: "Cama, Mesa e Banho" },
      { slug: "moveis-e-decoracao", name: "Móveis e Decoração" },
    ],
  },
  {
    slug: "beleza",
    name: "Beleza & Cuidados",
    words: [
      "perfume", "eau de", "colonia", "maquiagem", "batom", "base liquida", "rimel", "mascara de cilios",
      "shampoo", "condicionador", "creme", "hidratante", "protetor solar", "skin care", "serum", "secador",
      "chapinha", "prancha", "escova rotativa", "barbeador", "aparador", "desodorante", "sabonete",
      "escova de dente", "creme dental", "boticario", "natura", "loreal", "nivea",
    ],
    promobit: [
      { slug: "perfumes-e-beleza", name: "Perfumes e Beleza" },
      { slug: "saude-e-higiene", name: "Saúde e Higiene" },
    ],
  },
  {
    slug: "moda",
    name: "Moda & Acessórios",
    words: [
      "camiseta", "camisa", "blusa", "calca", "bermuda", "short", "vestido", "saia", "tenis", "sapato",
      "sandalia", "chinelo", "bota!", "bolsa", "mochila", "carteira", "relogio", "jaqueta", "moletom",
      "casaco", "cueca", "calcinha", "sutia", "meia!", "meias!", "lingerie", "oculos", "bone!", "pijama",
      "nike", "adidas", "puma", "olympikus", "havaianas",
    ],
    promobit: [
      { slug: "moda-e-calcados-femininos", name: "Moda Feminina" },
      { slug: "moda-e-calcados-masculinos", name: "Moda Masculina" },
      { slug: "relogios-e-joias", name: "Relógios e Joias" },
    ],
  },
  {
    slug: "fitness",
    name: "Fitness & Suplementos",
    words: [
      "whey", "creatina", "suplemento", "pre-treino", "pre treino", "bcaa", "colageno", "proteina", "barra de proteina",
      "termogenico", "academia", "halter", "anilha", "kettlebell", "elastico de treino", "tapete de yoga",
      "yoga", "bicicleta", "bike!", "corrida", "esteira eletrica", "squeeze", "growth", "max titanium",
      "integralmedica",
    ],
    promobit: [
      { slug: "suplementos-e-fitness", name: "Suplementos e Fitness" },
      { slug: "esporte-e-lazer", name: "Esporte e Lazer" },
    ],
  },
  {
    slug: "bebes",
    name: "Bebês & Crianças",
    words: [
      "bebe", "fralda", "pampers", "huggies", "infantil", "crianca", "mamadeira", "chupeta", "lenco umedecido",
      "berco", "cadeirinha", "carrinho de bebe", "fisher-price", "mega bloks",
    ],
    promobit: [{ slug: "bebes-e-criancas", name: "Bebês e Crianças" }],
  },
  {
    slug: "brinquedos",
    name: "Brinquedos",
    words: [
      "brinquedo", "lego", "boneca", "boneco", "barbie", "hot wheels", "nerf", "pelucia", "quebra-cabeca",
      "quebra cabeca", "jogo de tabuleiro", "tabuleiro", "carrinho de controle", "pista de corrida",
      "playmobil", "funko", "massinha", "play-doh", "slime", "beyblade", "pokemon", "patinete", "velotrol",
      "triciclo", "fisher-price", "mega bloks", "hasbro", "mattel", "monopoly", "uno!", "cubo magico",
      "dinossauro", "action figure", "miniatura", "kit de montar", "blocos de montar", "casinha de boneca",
    ],
    promobit: [],
  },
  {
    slug: "pet",
    name: "Pet",
    words: [
      "pet!", "pets!", "cachorro", "cao!", "caes!", "gato!", "gatos!", "racao", "areia sanitaria", "coleira",
      "peitoral", "petisco", "arranhador", "comedouro", "golden formula", "premier pet", "pedigree", "whiskas",
    ],
    // Nomes de comida/objeto com bicho no meio: chocolate "língua de gato", "cachorro-quente", "garrafa pet".
    exclude: ["lingua de gato", "linguas de gato", "cachorro quente", "cachorros quentes", "garrafa pet", "garrafas pet"],
    promobit: [{ slug: "petshop", name: "Pet Shop" }],
  },
  {
    slug: "mercado",
    name: "Mercado & Bebidas",
    words: [
      "biscoito", "bolacha", "cafe!", "capsula", "chocolate", "cerveja", "vinho", "vodka", "whisky", "gin!",
      "refrigerante", "leite", "arroz", "feijao", "azeite", "acucar", "sabao", "lava roupas", "detergente",
      "papel higienico", "amaciante", "nescau", "nescafe", "oreo", "heineken",
    ],
    promobit: [
      { slug: "supermercado-e-delivery", name: "Supermercado" },
      { slug: "bebidas", name: "Bebidas" },
    ],
  },
  {
    slug: "ferramentas",
    name: "Ferramentas & Reforma",
    words: [
      "furadeira", "parafusadeira", "martelete", "serra!", "esmerilhadeira", "ferramenta", "jogo de chaves",
      "lavadora de alta pressao", "wap!", "torneira", "chuveiro", "jardim", "mangueira", "bosch", "makita",
      "dewalt", "black+decker", "tramontina",
    ],
    promobit: [
      { slug: "ferramentas-e-jardim", name: "Ferramentas e Jardim" },
      { slug: "casa-e-construcao", name: "Casa e Construção" },
    ],
  },
  {
    slug: "auto",
    name: "Carro & Moto",
    words: ["pneu", "carro!", "moto!", "automotivo", "oleo de motor", "capacete", "som automotivo", "calibrador", "aspirador automotivo"],
    promobit: [{ slug: "pecas-e-acessorios-para-automoveis", name: "Carro e Moto" }],
  },
];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Títulos de livro ficam fora dos nichos do catálogo ("Jogos Vorazes" não é games, "O Jardim
 * Secreto" não é ferramentas) — livro é do nicho geek, que acha os seus pela busca/fonte própria.
 */
export const BOOK_MARKERS = "\\b(?:livros?|edicao|vol\\.?\\s*\\d|volume|capa dura|hq|ebook|box com \\d+ livros)\\b";

/**
 * Lista de palavras → regex para `Niche.titleFilter`. Espaços casam qualquer separador
 * ("placa de video" pega "Placa-de-Vídeo"), o título é comparado sem acento e títulos de livro
 * não casam (BOOK_MARKERS).
 */
/** Filtro do "geral": qualquer título que não pareça livro (para fontes sem nicho, ex.: Pechinchou). */
export const CATCH_ALL_FILTER = `^(?!.*${BOOK_MARKERS}).`;

function wordPattern(word: string): string {
  const wholeWord = word.endsWith("!");
  const term = escapeRegExp((wholeWord ? word.slice(0, -1) : word).trim().toLowerCase()).replace(/\s+/g, "[\\s-]+");
  return `\\b${term}${wholeWord ? "\\b" : ""}`;
}

export function wordsToTitleFilter(words: string[], exclude: string[] = []): string {
  const excluded = exclude.length > 0 ? `(?!.*(?:${exclude.map(wordPattern).join("|")}))` : "";
  return `^(?!.*${BOOK_MARKERS})${excluded}.*(?:${words.map(wordPattern).join("|")})`;
}
