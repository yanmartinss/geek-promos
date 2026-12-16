/**
 * X, Threads e Bluesky pela API oficial do Buffer (https://developers.buffer.com), portado do
 * `buffer.ts` do pega-oferta. Cada canal do Buffer vira um Channel com `target` = id do canal no
 * Buffer. Plano grátis: 3 canais por conta — dá para juntar contas via Channel.bufferApiKey.
 */
import type { Platform } from "../../../generated/prisma/client.js";
import { formatSocialText, type SocialPlatform } from "./format.js";
import type { Notifier, Offer, OfferContext } from "./types.js";

const API = "https://api.buffer.com";
const TIMEOUT_MS = 20_000;

/** Nome do serviço no Buffer → plataforma aqui. */
export const BUFFER_SERVICES: Record<string, SocialPlatform> = {
  twitter: "X",
  threads: "THREADS",
  bluesky: "BLUESKY",
};

export function isSocialPlatform(platform: Platform): platform is SocialPlatform {
  return platform === "X" || platform === "THREADS" || platform === "BLUESKY";
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export class BufferError extends Error {}

export async function bufferGraphql<T>(
  apiKey: string,
  query: string,
  variables: Record<string, unknown> = {},
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  const response = await fetchImpl(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (response.status === 401 || response.status === 403) {
    throw new BufferError("O Buffer recusou a chave — confira ou gere outra em Buffer → Settings → API.");
  }
  if (response.status === 429) throw new BufferError("Limite de pedidos do Buffer atingido — tente mais tarde.");

  const body = (await response.json().catch(() => null)) as {
    data?: T;
    errors?: { message?: string; extensions?: { code?: string } }[];
  } | null;
  if (!response.ok || !body) throw new BufferError(`Buffer respondeu HTTP ${response.status}`);

  const [error] = body.errors ?? [];
  if (error) {
    if (error.extensions?.code === "UNAUTHENTICATED") throw new BufferError("Chave do Buffer expirada ou revogada.");
    throw new BufferError(error.message ?? "Erro no Buffer");
  }
  return body.data as T;
}

export interface BufferChannel {
  id: string;
  name: string;
  service: string;
  /** Plataforma correspondente aqui, ou null se o bot ainda não publica nessa rede. */
  platform: SocialPlatform | null;
  blocked: boolean;
}

/** Canais da conta do Buffer — usado por `pnpm channels buffer` para achar os ids. */
export async function listBufferChannels(apiKey: string, fetchImpl: FetchLike = fetch): Promise<BufferChannel[]> {
  const account = await bufferGraphql<{ account: { organizations: { id: string }[] } }>(
    apiKey,
    "query { account { organizations { id } } }",
    {},
    fetchImpl,
  );
  const organizationId = account.account?.organizations?.[0]?.id;
  if (!organizationId) throw new BufferError("Essa conta do Buffer não tem organização.");

  const data = await bufferGraphql<{
    channels: { id: string; name: string; service: string; isLocked: boolean; isDisconnected: boolean }[];
  }>(
    apiKey,
    "query($org: OrganizationId!) { channels(input: { organizationId: $org }) { id name service isLocked isDisconnected } }",
    { org: organizationId },
    fetchImpl,
  );

  return (data.channels ?? []).map((channel) => ({
    id: channel.id,
    name: channel.name,
    service: channel.service,
    platform: BUFFER_SERVICES[channel.service] ?? null,
    blocked: channel.isLocked || channel.isDisconnected,
  }));
}

const CREATE_POST = `mutation($input: CreatePostInput!) {
  createPost(input: $input) {
    ... on PostActionSuccess { post { id status } }
    ... on MutationError { message }
  }
}`;

export class BufferNotifier implements Notifier {
  constructor(
    readonly platform: SocialPlatform,
    /** Id do canal no Buffer. */
    readonly target: string,
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async send(offer: Offer, context: OfferContext): Promise<void> {
    const text = formatSocialText(offer, this.platform, context);
    if (!text) throw new BufferError(`Link longo demais para caber num post do ${this.platform}`);

    const input: Record<string, unknown> = {
      channelId: this.target,
      schedulingType: "automatic",
      mode: "shareNow",
      text,
      ...(offer.imageUrl && /^https:\/\//i.test(offer.imageUrl) ? { assets: [{ image: { url: offer.imageUrl } }] } : {}),
    };

    const data = await bufferGraphql<{ createPost?: { post?: { id: string; status: string }; message?: string } }>(
      this.apiKey,
      CREATE_POST,
      { input },
      this.fetchImpl,
    );

    const post = data.createPost?.post;
    if (!post) throw new BufferError(data.createPost?.message ?? "O Buffer não aceitou o post");
    if (post.status === "error") throw new BufferError("O Buffer aceitou, mas a rede recusou o post");
  }
}
