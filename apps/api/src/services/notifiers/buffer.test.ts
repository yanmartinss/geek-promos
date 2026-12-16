import { describe, expect, it, vi } from "vitest";

import { BufferError, BufferNotifier, listBufferChannels } from "./buffer.js";
import { NO_CONTEXT, type Offer } from "./types.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const offer = {
  title: "Duna - Frank Herbert",
  promotionalPrice: "49.9",
  originalPrice: "99.9",
  discountPercent: "50",
  coupon: null,
  imageUrl: "https://m.media-amazon.com/duna.jpg",
  affiliateUrl: "https://www.amazon.com.br/dp/B0C1D2E3F4?tag=meutag-20",
} as unknown as Offer;

describe("BufferNotifier", () => {
  it("publishes now with the short text and the product photo", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) =>
      jsonResponse({ data: { createPost: { post: { id: "p1", status: "sent" } } } }),
    );
    await new BufferNotifier("X", "chan-1", "key-123", fetchImpl).send(offer, NO_CONTEXT);

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://api.buffer.com");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer key-123");
    const { variables } = JSON.parse(init.body as string);
    expect(variables.input).toMatchObject({
      channelId: "chan-1",
      mode: "shareNow",
      assets: [{ image: { url: "https://m.media-amazon.com/duna.jpg" } }],
    });
    expect(variables.input.text).toContain("🔥 Duna - Frank Herbert");
    expect(variables.input.text.endsWith(offer.affiliateUrl)).toBe(true);
  });

  it("throws the Buffer's message when the post is refused", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ data: { createPost: { message: "Channel is locked" } } }));
    await expect(new BufferNotifier("X", "c", "k", fetchImpl).send(offer, NO_CONTEXT)).rejects.toThrow("Channel is locked");
  });

  it("explains a rejected key", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, 401));
    await expect(new BufferNotifier("X", "c", "k", fetchImpl).send(offer, NO_CONTEXT)).rejects.toThrow(/recusou a chave/);
  });

  it("does not call the API when the link cannot fit", async () => {
    const fetchImpl = vi.fn();
    const huge = { ...offer, affiliateUrl: `https://x.com/${"a".repeat(400)}` } as Offer;
    await expect(new BufferNotifier("BLUESKY", "c", "k", fetchImpl).send(huge, NO_CONTEXT)).rejects.toBeInstanceOf(BufferError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("listBufferChannels", () => {
  it("maps Buffer services to platforms and flags blocked channels", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ data: { account: { organizations: [{ id: "org-1" }] } } }))
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            channels: [
              { id: "a", name: "geekpromos", service: "twitter", isLocked: false, isDisconnected: false },
              { id: "b", name: "geek.promos", service: "instagram", isLocked: false, isDisconnected: true },
            ],
          },
        }),
      );

    expect(await listBufferChannels("k", fetchImpl)).toEqual([
      { id: "a", name: "geekpromos", service: "twitter", platform: "X", blocked: false },
      { id: "b", name: "geek.promos", service: "instagram", platform: null, blocked: true },
    ]);
    expect(JSON.parse(fetchImpl.mock.calls[1]![1].body).variables).toEqual({ org: "org-1" });
  });
});
