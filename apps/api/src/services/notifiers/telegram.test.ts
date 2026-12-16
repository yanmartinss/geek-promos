import { describe, expect, it } from "vitest";

import { downloadImage, isPhotoUrlError } from "./telegram.js";

describe("isPhotoUrlError", () => {
  it("detects Telegram failing to fetch the photo URL", () => {
    expect(isPhotoUrlError(new Error("400: Bad Request: failed to get HTTP URL content"))).toBe(true);
    expect(isPhotoUrlError(new Error("400: Bad Request: wrong type of the web page content"))).toBe(true);
    expect(isPhotoUrlError(new Error("403: Forbidden: bot is not a member of the channel chat"))).toBe(false);
  });
});

describe("downloadImage", () => {
  const image = (status: number, headers: Record<string, string>, body = "img") =>
    new Response(status >= 300 && status < 400 ? null : body, { status, headers });

  it("follows redirects and returns the bytes", async () => {
    const calls: string[] = [];
    const fetcher = async (url: string) => {
      calls.push(url);
      return calls.length === 1
        ? image(302, { location: "/real.jpg" })
        : image(200, { "content-type": "image/jpeg" }, "jpeg-bytes");
    };
    const bytes = await downloadImage("https://cdn.example.com/a.jpg", fetcher);
    expect(bytes.toString()).toBe("jpeg-bytes");
    expect(calls).toEqual(["https://cdn.example.com/a.jpg", "https://cdn.example.com/real.jpg"]);
  });

  it("rejects non-image responses and HTTP errors", async () => {
    await expect(downloadImage("https://x.com/a", async () => image(200, { "content-type": "text/html" }))).rejects.toThrow(
      /não é imagem/,
    );
    await expect(downloadImage("https://x.com/a", async () => image(403, {}))).rejects.toThrow(/HTTP 403/);
  });
});
