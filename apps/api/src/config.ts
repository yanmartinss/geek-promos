import "./load-env.js";
import { z } from "zod";

/** Variável vazia no .env (`FOO=`) conta como não configurada. */
const optionalString = z.preprocess((value) => (value === "" ? undefined : value), z.string().optional());

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  /** Só usado pelo seed para criar o canal inicial — os destinos ficam na tabela "channels". */
  TELEGRAM_CHAT_ID: z.string().optional(),
  EVOLUTION_API_URL: z.string().optional(),
  EVOLUTION_API_KEY: z.string().optional(),
  EVOLUTION_INSTANCE: z.string().optional(),
  /** Só usado pelo seed para criar o canal inicial do WhatsApp. */
  EVOLUTION_WHATSAPP_ID: z.string().optional(),
  OFFER_DEDUP_DAYS: z.coerce.number().int().positive().default(7),
  MIN_DISCOUNT_PERCENT: z.coerce.number().nonnegative().default(20),
  /** Defaults do nicho "geek" criado pelo seed — depois disso as palavras-chave vivem na tabela "niches". */
  SEARCH_KEYWORDS: z
    .string()
    .default(
      "livro box colecionador,livros mais vendidos,livro ficção cientifica,livro fantasia,livro romance romantasy,livro darkside books,livro pipoca e nanquim,box senhor dos aneis,box harry potter,box percy jackson,graphic novel,kindle paperwhite,capa kindle,luminaria para leitura,marcador de pagina,board game jogos de tabuleiro,livro capa dura luxo,livro stephen king,livro george rr martin",
    ),
  TITLE_KEYWORD_FILTER: z
    .string()
    .default(
      "livro|graphic novel|colecionável|colecionavel|jogo de tabuleiro|board game",
    ),
  SCRAPER_MAX_ITEMS_PER_KEYWORD: z.coerce.number().int().positive().default(20),
  SCRAPER_MAX_ITEMS_PER_KEYWORD_ML: z.coerce.number().int().positive().default(12),
  SCRAPER_PAGE_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  SCRAPER_NAV_DELAY_MS: z.coerce.number().int().positive().default(2000),
  SCRAPER_CONCURRENCY: z.coerce.number().int().positive().default(1),
  SCRAPER_BATCH_SIZE: z.coerce.number().int().positive().default(4),
  SCRAPER_BATCH_DELAY_MS: z.coerce.number().int().positive().default(180000),
  SCRAPER_BLOCK_COOLDOWN_MS: z.coerce.number().int().positive().default(300000),
  SCRAPER_PROXY_URL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().url().optional(),
  ),
  ML_CLIENT_ID: z.string().min(1),
  ML_CLIENT_SECRET: z.string().min(1),
  ML_REDIRECT_URI: z.string().url(),
  ML_SITE_ID: z.string().default("MLB"),
  ML_ACCESS_TOKEN: z.string().optional(),
  ML_REFRESH_TOKEN: z.string().optional(),
  MATT_TOOL: z.string().min(1),
  MATT_WORD: z.string().min(1),
  AMAZON_ASSOCIATE_TAG: z.string().optional(),
  SHOPEE_AFFILIATE_ID: optionalString,
  SHOPEE_API_APP_ID: optionalString,
  SHOPEE_API_SECRET: optionalString,
  ALIEXPRESS_AFF_SHORT_KEY: optionalString,
  BUFFER_API_KEY: optionalString,
  DASHBOARD_PASSWORD: optionalString,
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error(
    "❌ Configuração de ambiente inválida:",
    parsed.error.flatten().fieldErrors,
  );
  process.exit(1);
}

const env = parsed.data;

const evolution = resolveEvolutionConfig();
const amazon = resolveAmazonConfig();

export const config = {
  port: env.PORT,
  telegram: {
    botToken: env.TELEGRAM_BOT_TOKEN,
  },
  evolution,
  /** Chave padrão do Buffer (X/Threads/Bluesky); cada canal pode ter a sua em channels.bufferApiKey. */
  buffer: { apiKey: env.BUFFER_API_KEY ?? null },
  /** Senha do painel (/painel); sem ela o painel fica aberto — ok só em localhost. */
  dashboard: { password: env.DASHBOARD_PASSWORD ?? null },
  offer: {
    dedupDays: env.OFFER_DEDUP_DAYS,
    minDiscountPercent: env.MIN_DISCOUNT_PERCENT,
  },
  seedDefaults: {
    keywords: env.SEARCH_KEYWORDS.split(",")
      .map((keyword) => keyword.trim())
      .filter(Boolean),
    titleFilter: env.TITLE_KEYWORD_FILTER,
    telegramChatId: env.TELEGRAM_CHAT_ID ?? null,
    whatsappId: env.EVOLUTION_WHATSAPP_ID ?? null,
  },
  scraper: {
    maxItemsPerKeyword: env.SCRAPER_MAX_ITEMS_PER_KEYWORD,
    maxItemsPerKeywordMercadoLivre: env.SCRAPER_MAX_ITEMS_PER_KEYWORD_ML,
    pageTimeoutMs: env.SCRAPER_PAGE_TIMEOUT_MS,
    navDelayMs: env.SCRAPER_NAV_DELAY_MS,
    concurrency: env.SCRAPER_CONCURRENCY,
    batchSize: env.SCRAPER_BATCH_SIZE,
    batchDelayMs: env.SCRAPER_BATCH_DELAY_MS,
    blockCooldownMs: env.SCRAPER_BLOCK_COOLDOWN_MS,
    proxyUrl: env.SCRAPER_PROXY_URL ?? null,
  },
  mercadoLivreApi: {
    clientId: env.ML_CLIENT_ID,
    clientSecret: env.ML_CLIENT_SECRET,
    redirectUri: env.ML_REDIRECT_URI,
    siteId: env.ML_SITE_ID,
  },
  amazon,
  /** Suas contas de afiliado — única fonte das tags aplicadas nos links (services/affiliate). */
  affiliate: {
    amazonTag: amazon?.associateTag ?? null,
    mercadoLivre: { word: env.MATT_WORD, tool: env.MATT_TOOL },
    shopeeId: env.SHOPEE_AFFILIATE_ID ?? null,
    shopeeApi:
      env.SHOPEE_API_APP_ID && env.SHOPEE_API_SECRET
        ? { appId: env.SHOPEE_API_APP_ID, secret: env.SHOPEE_API_SECRET }
        : null,
    aliexpressKey: env.ALIEXPRESS_AFF_SHORT_KEY ?? null,
  },
};

function resolveEvolutionConfig() {
  const url = env.EVOLUTION_API_URL;
  const apiKey = env.EVOLUTION_API_KEY;
  const instance = env.EVOLUTION_INSTANCE;

  if (!url || !apiKey || !instance) {
    console.warn(
      "⚠️  Evolution API não configurada — envio WhatsApp desabilitado",
    );
    return null;
  }

  return { url, apiKey, instance };
}

function resolveAmazonConfig() {
  const associateTag = env.AMAZON_ASSOCIATE_TAG;

  if (!associateTag) {
    console.warn(
      "⚠️  Amazon Associates não configurado — scraping da Amazon desabilitado",
    );
    return null;
  }

  return { associateTag };
}
