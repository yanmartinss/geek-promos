/**
 * `pnpm channels <comando>` — gerencia nichos, canais e fontes sem precisar de SQL.
 *
 *   list                              mostra nichos, canais e fontes
 *   add --platform TELEGRAM --target <chat_id> --niche geek [opções]
 *                                     cria um canal (opções abaixo)
 *   buffer [--key <chave>]            lista os canais da sua conta do Buffer (para achar o id)
 *   niche-on <slug> | niche-off <slug>
 *   channel-on <nome> | channel-off <nome>
 *   schedule <nome> --peak [--offset N]   posta ao longo do dia nos horários de pico (+N minutos)
 *   schedule <nome> --slots 08:00,12:30    posta só nesses horários (Brasília)
 *   schedule <nome> --off                  volta a postar assim que acha a oferta
 *                                     Com horários, cada horário posta a oferta de maior nota da fila.
 *
 * Opções do add: --name, --bot-token (Telegram: outro bot), --evolution-instance, --buffer-key,
 * --min-discount N, --min-score N (padrão 80 nas redes sociais), --only-lowest, --daily-limit N,
 * --price-min N, --price-max N, --stores AMAZON,MERCADO_LIVRE. --niche aceita vários: geek,tech
 */
import { parseArgs } from "node:util";

import type { Platform, Store } from "../../generated/prisma/client.js";
import { config } from "../config.js";
import { prisma } from "../lib/prisma.js";
import { isSocialPlatform, listBufferChannels } from "../services/notifiers/buffer.js";
import { parseSlot, peakSlots } from "../services/scheduling/post-slots.js";

const PLATFORMS: Platform[] = ["TELEGRAM", "WHATSAPP", "X", "THREADS", "BLUESKY", "INSTAGRAM"];
const STORES: Store[] = ["AMAZON", "MERCADO_LIVRE", "SHOPEE", "ALIEXPRESS"];
/** Redes sociais recebem só as melhores: ~28% das ofertas tiravam 80+ em dez/2026. */
const SOCIAL_DEFAULT_MIN_SCORE = 80;

class UsageError extends Error {}

function toInt(value: string | undefined, flag: string): number | undefined {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) throw new UsageError(`${flag} precisa ser um número inteiro >= 0`);
  return number;
}

function mask(secret: string | null): string {
  return secret ? `••••${secret.slice(-4)}` : "";
}

async function list(): Promise<void> {
  const niches = await prisma.niche.findMany({ orderBy: { createdAt: "asc" }, include: { channels: true, sources: true } });
  console.log("\n📚 Nichos");
  for (const niche of niches) {
    console.log(
      `  ${niche.active ? "🟢" : "⚪"} ${niche.slug.padEnd(10)} ${niche.name} — ${niche.keywords.length} palavra(s)-chave, ` +
        `${niche.channels.length} canal(is), ${niche.sources.length} fonte(s)`,
    );
  }

  const channels = await prisma.channel.findMany({ orderBy: { createdAt: "asc" }, include: { niches: true } });
  console.log("\n📣 Canais");
  if (channels.length === 0) console.log("  (nenhum — crie com `pnpm channels add`)");
  for (const channel of channels) {
    const rules = [
      channel.minDiscount ? `desconto ≥ ${channel.minDiscount}%` : "",
      channel.minScore ? `nota ≥ ${channel.minScore}` : "",
      channel.onlyLowestPrice ? "só menor preço" : "",
      channel.priceMin !== null ? `≥ R$${channel.priceMin}` : "",
      channel.priceMax !== null ? `≤ R$${channel.priceMax}` : "",
      channel.stores.length ? channel.stores.join("/") : "",
      channel.dailyLimit !== null ? `máx ${channel.dailyLimit}/dia` : "",
      channel.telegramBotToken ? `bot ${mask(channel.telegramBotToken)}` : "",
      channel.bufferApiKey ? `buffer ${mask(channel.bufferApiKey)}` : "",
      channel.postSlots.length ? `${channel.postSlots.length} horários (${channel.postSlots.join(" ")})` : "",
      channel.nicheTitleFilters ? `filtro de título em: ${Object.keys(channel.nicheTitleFilters as object).join(", ")}` : "",
    ].filter(Boolean);
    console.log(
      `  ${channel.active ? "🟢" : "⚪"} ${channel.name} — ${channel.platform} ${channel.target} — nichos: ` +
        `${channel.niches.map((n) => n.slug).join(", ") || "(nenhum)"}${rules.length ? ` — ${rules.join(", ")}` : ""}`,
    );
  }

  const sources = await prisma.source.findMany({ orderBy: { createdAt: "asc" }, include: { niche: true } });
  console.log("\n📥 Fontes");
  for (const source of sources) {
    const runs = source.active && (!source.niche || source.niche.active);
    console.log(`  ${runs ? "🟢" : "⚪"} ${source.name} — ${source.niche ? `nicho ${source.niche.slug}` : "classifica pelo título"}`);
  }
  console.log("\n🟢 = rodando/ativo   ⚪ = parado (canal/nicho desativado)\n");
}

async function add(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      platform: { type: "string" },
      target: { type: "string" },
      niche: { type: "string" },
      name: { type: "string" },
      "bot-token": { type: "string" },
      "evolution-instance": { type: "string" },
      "buffer-key": { type: "string" },
      "min-discount": { type: "string" },
      "min-score": { type: "string" },
      "only-lowest": { type: "boolean" },
      "daily-limit": { type: "string" },
      "price-min": { type: "string" },
      "price-max": { type: "string" },
      stores: { type: "string" },
    },
  });

  const platform = values.platform?.toUpperCase() as Platform | undefined;
  if (!platform || !PLATFORMS.includes(platform)) throw new UsageError(`--platform precisa ser um de: ${PLATFORMS.join(", ")}`);
  if (!values.target) throw new UsageError("--target é obrigatório (chat_id do Telegram, número do WhatsApp ou id do canal no Buffer)");
  if (!values.niche) throw new UsageError("--niche é obrigatório (ex.: --niche geek ou --niche geek,tech)");

  const slugs = values.niche.split(",").map((s) => s.trim()).filter(Boolean);
  const found = await prisma.niche.findMany({ where: { slug: { in: slugs } } });
  const missing = slugs.filter((slug) => !found.some((n) => n.slug === slug));
  if (missing.length) throw new UsageError(`Nicho(s) não encontrado(s): ${missing.join(", ")} — veja \`pnpm channels list\``);

  const stores = values.stores?.split(",").map((s) => s.trim().toUpperCase()) ?? [];
  const badStores = stores.filter((s) => !STORES.includes(s as Store));
  if (badStores.length) throw new UsageError(`Loja(s) inválida(s): ${badStores.join(", ")} — use ${STORES.join(", ")}`);

  const minScore = toInt(values["min-score"], "--min-score") ?? (isSocialPlatform(platform) ? SOCIAL_DEFAULT_MIN_SCORE : 0);
  const dailyLimit = toInt(values["daily-limit"], "--daily-limit");
  const priceMin = toInt(values["price-min"], "--price-min");
  const priceMax = toInt(values["price-max"], "--price-max");

  const channel = await prisma.channel.create({
    data: {
      name: values.name ?? `${platform} ${slugs.join("+")}`,
      platform,
      target: values.target,
      telegramBotToken: values["bot-token"] ?? null,
      evolutionInstance: values["evolution-instance"] ?? null,
      bufferApiKey: values["buffer-key"] ?? null,
      minDiscount: toInt(values["min-discount"], "--min-discount") ?? 0,
      minScore,
      onlyLowestPrice: values["only-lowest"] ?? false,
      dailyLimit: dailyLimit ?? null,
      priceMin: priceMin ?? null,
      priceMax: priceMax ?? null,
      stores: stores as Store[],
      niches: { connect: found.map(({ id }) => ({ id })) },
    },
  });

  console.log(`✅ Canal "${channel.name}" criado (${platform} ${channel.target}) nos nichos: ${slugs.join(", ")}.`);
  if (minScore > 0) console.log(`   Nota mínima ${minScore}.`);
  const inactive = found.filter((n) => !n.active);
  if (inactive.length) {
    console.log(`⚠️  Nicho(s) desativado(s): ${inactive.map((n) => n.slug).join(", ")} — ative com \`pnpm channels niche-on <slug>\`.`);
  }
}

async function buffer(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { key: { type: "string" } } });
  const apiKey = values.key ?? config.buffer.apiKey;
  if (!apiKey) throw new UsageError("Sem chave do Buffer: coloque BUFFER_API_KEY no .env ou passe --key <chave>");

  const channels = await listBufferChannels(apiKey);
  const registered = await prisma.channel.findMany({ where: { target: { in: channels.map((c) => c.id) } } });

  console.log("\n🔗 Canais na sua conta do Buffer");
  for (const channel of channels) {
    const already = registered.find((r) => r.target === channel.id);
    const status = channel.blocked
      ? "⛔ bloqueado/desconectado no Buffer"
      : !channel.platform
        ? `⚪ ${channel.service} ainda não suportado`
        : already
          ? `🟢 já cadastrado como "${already.name}"`
          : `➕ pnpm channels add --platform ${channel.platform} --target ${channel.id} --niche geek --name "${channel.platform} ${channel.name}"`;
    console.log(`  ${channel.service.padEnd(10)} ${channel.name.padEnd(20)} id=${channel.id}\n     ${status}`);
  }
  console.log();
}

async function setActive(model: "niche" | "channel", key: string | undefined, active: boolean): Promise<void> {
  if (!key) throw new UsageError(`Informe o ${model === "niche" ? "slug do nicho" : "nome do canal"}`);
  const { count } =
    model === "niche"
      ? await prisma.niche.updateMany({ where: { slug: key }, data: { active } })
      : await prisma.channel.updateMany({ where: { name: key }, data: { active } });
  if (count === 0) throw new UsageError(`"${key}" não encontrado — veja \`pnpm channels list\``);
  console.log(`${active ? "🟢 Ativado" : "⚪ Desativado"}: ${key}`);
}

async function schedule(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { peak: { type: "boolean" }, offset: { type: "string" }, slots: { type: "string" }, off: { type: "boolean" } },
  });
  const name = positionals[0];
  if (!name) throw new UsageError("Informe o nome do canal: pnpm channels schedule \"X Tech Promos\" --peak --offset 20");

  let slots: string[];
  if (values.off) slots = [];
  else if (values.peak) slots = peakSlots(toInt(values.offset, "--offset") ?? 0);
  else if (values.slots) {
    slots = values.slots.split(",").map((slot) => slot.trim()).filter(Boolean);
    const bad = slots.filter((slot) => parseSlot(slot) === null);
    if (bad.length) throw new UsageError(`Horário(s) inválido(s): ${bad.join(", ")} — use HH:MM`);
    slots.sort((a, b) => parseSlot(a)! - parseSlot(b)!);
  } else throw new UsageError("Use --peak [--offset N], --slots HH:MM,HH:MM ou --off");

  const { count } = await prisma.channel.updateMany({ where: { name }, data: { postSlots: slots } });
  if (count === 0) throw new UsageError(`"${name}" não encontrado — veja \`pnpm channels list\``);
  if (slots.length === 0) {
    await prisma.queuedOffer.deleteMany({ where: { channel: { name } } });
    console.log(`⚡ ${name}: volta a postar assim que acha a oferta.`);
  } else {
    console.log(`🕒 ${name}: ${slots.length} horários — ${slots.join(" ")}`);
  }
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case "list":
    case undefined:
      return list();
    case "add":
      return add(args);
    case "buffer":
      return buffer(args);
    case "niche-on":
      return setActive("niche", args[0], true);
    case "niche-off":
      return setActive("niche", args[0], false);
    case "channel-on":
      return setActive("channel", args[0], true);
    case "channel-off":
      return setActive("channel", args[0], false);
    case "schedule":
      return schedule(args);
    default:
      throw new UsageError(`Comando desconhecido "${command}". Use: list, add, buffer, niche-on, niche-off, channel-on, channel-off, schedule`);
  }
}

main()
  .catch((error: unknown) => {
    if (error instanceof UsageError || (error instanceof Error && error.name === "BufferError")) {
      console.error(`❌ ${error.message}`);
    } else {
      console.error("❌ Falha:", error);
    }
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
