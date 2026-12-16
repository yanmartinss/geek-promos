import type { Channel } from "../../../generated/prisma/client.js";
import { config } from "../../config.js";
import { BufferNotifier, isSocialPlatform } from "./buffer.js";
import { EvolutionNotifier } from "./evolution.js";
import { TelegramNotifier } from "./telegram.js";
import type { Notifier } from "./types.js";

export { NO_CONTEXT, type Notifier, type Offer, type OfferContext } from "./types.js";
export { BufferNotifier } from "./buffer.js";
export { EvolutionNotifier } from "./evolution.js";
export { TelegramNotifier } from "./telegram.js";

type ChannelTransport = Pick<Channel, "name" | "platform" | "target" | "telegramBotToken" | "evolutionInstance" | "bufferApiKey">;

/** Monta o notifier de um canal do banco, ou null (com aviso) se a plataforma não está configurada. */
export function notifierForChannel(channel: ChannelTransport): Notifier | null {
  if (isSocialPlatform(channel.platform)) {
    const apiKey = channel.bufferApiKey ?? config.buffer.apiKey;
    if (!apiKey) {
      console.warn(`⚠️  Canal "${channel.name}" é ${channel.platform} via Buffer, mas não há BUFFER_API_KEY nem chave no canal — pulando.`);
      return null;
    }
    return new BufferNotifier(channel.platform, channel.target, apiKey);
  }

  switch (channel.platform) {
    case "TELEGRAM":
      return new TelegramNotifier(channel.target, channel.telegramBotToken ?? config.telegram.botToken);

    case "WHATSAPP": {
      if (!config.evolution) {
        console.warn(`⚠️  Canal "${channel.name}" é WhatsApp, mas a Evolution API não está configurada — pulando.`);
        return null;
      }
      return new EvolutionNotifier(channel.target, {
        ...config.evolution,
        instance: channel.evolutionInstance ?? config.evolution.instance,
      });
    }

    default:
      console.warn(`⚠️  Canal "${channel.name}": plataforma ${channel.platform} ainda não suportada — pulando.`);
      return null;
  }
}
