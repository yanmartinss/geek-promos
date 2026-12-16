# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Geek Promos monitors deals on books and pop-culture products (books, collectibles, board/card games) on marketplaces (Mercado Livre and Amazon; Shopee planned) and pushes new offers to Telegram and WhatsApp (Evolution API). It's a pnpm/Turborepo monorepo with a single app today: `apps/api`.

## Commands

Run from repo root unless noted. Turborepo fans these out to workspaces (currently just `api`).

- `pnpm install` — install deps; also run `npx playwright install chromium` once inside `apps/api` (browser binaries aren't fetched automatically outside Docker)
- `pnpm dev` — run all apps in dev mode (turbo) → for `api`: `tsx watch src/server.ts`
- `pnpm build` — `tsc` build
- `pnpm lint` / `pnpm typecheck` — both run `tsc --noEmit` in `api` (there is no separate linter)

Inside `apps/api`:
- `pnpm test` — run vitest (`vitest run`)
- `pnpm test -- <file>` or `npx vitest run <path>` — run a single test file, e.g. `npx vitest run src/services/scraping/mercado-livre.service.test.ts`
- `pnpm scrape` — run the Playwright scraper once (`tsx src/run-scraper.ts`)
- `pnpm check-promotions` — run the full check-promotions job once (scrape/fetch → upsert → dispatch), same logic the cron runs
- `pnpm ml:oauth` — interactive OAuth setup for the Mercado Livre API (`src/scripts/ml-oauth-setup.ts`), writes tokens into the root `.env`
- `pnpm codegen` — Playwright codegen, useful when marketplace selectors change
- `pnpm db:seed` — idempotent seed (`src/scripts/seed.ts`): creates the `geek` niche from `SEARCH_KEYWORDS`/`TITLE_KEYWORD_FILTER`, the catch-all `geral` niche (titleFilter `.`) and the niche catalog from `services/niches/catalog.ts` (tech, celulares, games, casa, beleza, moda, fitness, bebes, brinquedos, pet, mercado, ferramentas, auto — active, with their Promobit pages; only tech/celulares have a few keyword searches), and channels from `TELEGRAM_CHAT_ID`/`EVOLUTION_WHATSAPP_ID`; never overwrites existing rows. Run it after migrating — without active niches and channels nothing is scraped or sent
- `pnpm channels [list|add|buffer|niche-on|niche-off|channel-on|channel-off]` — manage niches/channels without SQL (`src/scripts/channels.ts`; usage in its header). `add --platform X|THREADS|BLUESKY` defaults to `--min-score 80`; `buffer` lists the Buffer account's channel ids with a ready-to-paste `add` command
- `pnpm test-send [--niche <slug>] [--lowest]` — creates a mock product in the niche(s) and dispatches it to their real channels
- `npx prisma migrate dev` / `npx prisma generate` — schema changes (Prisma client output is `apps/api/generated/prisma`, not the default location)

Docker: `docker-compose.dev.yml` runs `api-dev` for local dev; `apps/api/Dockerfile` is the production build (multi-stage, installs Playwright's Chromium in the runtime image). `docker-compose.dev.yml` doesn't define its own `postgres` service — it depends on the one in `docker-compose.yml` — so start both files together:
```
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d api-dev postgres
```
There's a single `.env`/`.env.example` at the repo root — used by Docker Compose for `${VAR}` substitution (both compose files) and `env_file` (`api-dev`), and loaded by the Node code itself via `src/load-env.ts` (resolves the root `.env` from the importing file's own location with `import.meta.dirname`, not from `process.cwd()`, so it works the same whether a script runs from the repo root or from `apps/api`). Without it, required vars like `TELEGRAM_BOT_TOKEN`/`ML_CLIENT_ID`/`MATT_TOOL` are missing, `config.ts` exits on invalid env, and the container crash-loops silently (scheduler never starts).

## Architecture

Everything lives in `apps/api/src`. Flow for the core feature (scrape → notify):

1. **`scheduler/cron.ts`** — `node-cron` fires every 10 minutes, calling `jobs/check-promotion.job.ts`.
2. **`jobs/check-promotion.job.ts`** — orchestrates: loads the active niches (`services/niches/niche-repository.ts`), runs the keyword scrapers (ML/Amazon) and the external sources (`services/sources/`) in parallel and processes each collector's offers as soon as it finishes (through a serial queue, so fast sources don't wait for the ML block cooldown; one failing collector doesn't stop the others), adds niches via `withTitleNiches` (an offer found by a niche keeps it plus `geral`; one from a niche-less source is classified by every niche's `titleFilter`, accent-insensitive; catalog filters skip book titles), `prisma.product.upsert` (keyed on `[store, externalId]`, accumulating niches, storing `score` from `services/offers/score.ts`), records the price (`services/offers/price-history.ts#recordPrice`, only when it changed), checks `checkLowestPrice` (tracked ≥7 days AND the price actually dropped to the 90-day minimum), then `dispatchOffer(product, { isLowestPrice })`. Ends with a `📊 Rodada` summary line, including offers stored for niches without any channel.
3. **`services/scraping/`** — two independent ways to get Mercado Livre offers, both producing the same `ScrapedOffer` shape:
   - `mercado-livre.service.ts` — Playwright scraper (playwright-extra + stealth plugin) that hits the public search/deals page and parses HTML cards. Has anti-bot measures (rotating UA, image/font blocking, retry-with-backoff, block-page detection) since it's scraping without an API key.
   - `mercado-livre-api.service.ts` — official Mercado Livre API search, requires OAuth token from `services/ml-auth/`. Reuses helpers (`computeDiscountPercent`, `dedupeByExternalId`) from the Playwright service module.
   - All scrapers tag links via `services/affiliate/tags.ts#applyTags(url, config.affiliate)` and drop the offer when no tag applies.
   - `run-scraper.ts` / `run-check-promotions.ts` are standalone entry points for manually invoking these outside the cron.
4. **`services/sources/`** — external offer sources stored in the `Source` table (seeded by `pnpm db:seed`): Promobit category pages and Pechinchou (Next.js `__NEXT_DATA__`, parsed in `aggregators.ts`; Promobit's store link comes from `/Redirect/to/<id>/`, one lookup at a time, 3 s apart, at most 10 per round, and a 2 h pause of all Promobit access after a 429/403) and public Telegram channels via the login-free `t.me/s/<channel>` preview (`telegram-preview.ts`; cursor in `Source.lastPostId`, first read only takes posts from the last 30 min). Free-text posts are parsed by `text-parsing.ts` (Brazilian prices ignoring shipping/installments/cashback, coupons, titles, URLs — ported from pega-oferta with its test cases). `normalize-offer.ts` applies cheap filters first (price, `MIN_DISCOUNT_PERCENT`), then `toAffiliateLink`; photo comes from the source, else the product page (`findProductImage`), else the post photo. A source with a niche feeds that niche; one without is classified by each active niche's `titleFilter` (`classifyNiches`). Items already processed are skipped for 12h (in-memory). Sources whose niche is inactive or has no active channel don't run; Promobit/Pechinchou pages rotate (`schedule.ts`: at most 5 per round, each at most every 30 min), Telegram sources run every round.
5. **`services/affiliate/`** — affiliate link engine (ported from pega-oferta). `config.affiliate` is the single source of your tags (Amazon, ML `matt_word`/`matt_tool`, Shopee id + optional Open API creds, AliExpress key). `tags.ts`: `stripForeignParams`, `applyTags`, `hasOwnTag`. `stores.ts`: official-domain allow-list (lookalikes like `amazon.zz` rejected), `reachedStore`, `extractStoreProductId` (same ids as the scrapers' `externalId`). `resolve-url.ts`: multi-hop unshortener (3xx, meta refresh, JS location, canonical, single product on page, ML `/social/` showcase `card-featured`) through `safe-fetch.ts` (SSRF guard: every hop must resolve to public IPs). `shopee-api.ts`: signed `generateShortLink`. `index.ts#toAffiliateLink(rawUrl)` chains it all for external links and returns `{ok:false, reason}` in Portuguese. `offer-dispatcher.ts` refuses any product whose `affiliateUrl` fails `hasOwnTag`.
6. **`services/ml-auth/`** — Mercado Livre OAuth: `oauth.ts` does the token exchange/refresh HTTP calls, `token-store.ts` holds tokens in memory (seeded from env) and persists refreshed tokens back to the root `.env` via `env-file.ts`. `ml-oauth-setup.ts` is the one-time interactive flow to obtain the first token pair.
7. **`services/offer-dispatcher.ts`** — finds the active `Channel`s linked to the product's niches; per channel applies `routing/channel-filter.ts`: `specificChannelOnSamePlatform` (on X/Threads/Bluesky a `geral`-only channel yields to a niche channel of the same network, since those networks forbid the same post from several of your accounts), `nicheTitleFilterReason` (`Channel.nicheTitleFilters` JSON `{ niche: regex }`: offers reaching the channel only through that niche must match, e.g. Tech Promos gets only consoles/controllers from `games`) and `rejectReason` (stores, min discount, `minScore`, `onlyLowestPrice`, price range — logs the reason in Portuguese), dedup (`isOfferAlreadySent`, window `OFFER_DEDUP_DAYS`) and `dailyLimit` (rolling 24h), then sends and records `SentOffer`. Dedup is per `(product, channel)`, so the same offer can go to several channels once each.
8. **`services/notifiers/`** — `Notifier` interface (`platform`, `target`, `send(offer)`); `index.ts#notifierForChannel(channel)` builds one per DB channel — Telegram uses `channel.telegramBotToken` or `TELEGRAM_BOT_TOKEN` (so each niche can have its own bot), WhatsApp needs `EVOLUTION_API_URL/KEY/INSTANCE` (`channel.evolutionInstance` overrides the instance); X/Threads/Bluesky go through `buffer.ts#BufferNotifier` (Buffer GraphQL `createPost` with `mode: shareNow`, product photo as asset; key from `channel.bufferApiKey` or `BUFFER_API_KEY`, `target` = Buffer channel id) with text from `format.ts#formatSocialText` (X counts links as 23 chars; Bluesky/Threads count the full link and return null — send fails with a clear error — when a huge link can't fit). INSTAGRAM exists in the enum but has no notifier (needs story art). `format.ts` builds the outgoing message text/layout shared by notifiers; `send(offer, context)` receives the `OfferContext` and adds the "🔥 Menor preço dos últimos 90 dias" line when `isLowestPrice`.
9. **`services/dashboard/`** — `/painel` (static HTML from `page.ts`, renders with `textContent` only) and `/api/painel` JSON (`dashboard-data.ts`): bot status, last `JobRun`, per-channel 24h usage vs `dailyLimit`, recent `SentOffer`s, `DispatchFailure`s (written by the dispatcher on send errors / missing notifier). Optional basic auth via `DASHBOARD_PASSWORD`.
10. **`lib/prisma.ts`** — shared Prisma client singleton, using the `@prisma/adapter-pg` driver adapter.

Config (`config.ts`) is a single Zod-validated object built from `process.env` at import time and exported as `config`; the app exits on invalid env rather than failing later. Add new env vars to the schema there (and to the root `.env.example`).

Prisma schema (`apps/api/prisma/schema.prisma`): a `Niche` ("bot" theme: `keywords`, `titleFilter` regex) is linked many-to-many to `Channel`s (destination: `platform` + `target` chat_id/number, plus per-channel rules and optional bot token/Evolution instance) and to `Product`s (unique on `[store, externalId]`). `SentOffer` records each send with `channelId` (FK) and `target`. `Source` (Promobit/Pechinchou/Telegram, optional niche, Telegram cursor) feeds offers in. Niches, channels and sources live in the DB, not env — edit them there (or extend the seed). Generated client output is customized to `apps/api/generated/prisma` — import types from there (e.g. `../../generated/prisma/client.js`), not `@prisma/client`.

## Notes

- Everything is ESM (`"type": "module"`); local imports use explicit `.js` extensions even though source is `.ts`.
- Tests are colocated (`*.service.test.ts` next to the module) and run with vitest.
- The repo is bilingual: log messages and env-var defaults (search keywords) are in Portuguese; code/identifiers are in English.
