import { describe, expect, it } from "vitest";

import { isPrivateIp, isPublicUrl } from "./safe-fetch.js";

describe("isPrivateIp", () => {
  it.each(["127.0.0.1", "10.1.2.3", "192.168.0.10", "172.16.5.5", "169.254.169.254", "::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1"])(
    "blocks %s",
    (ip) => {
      expect(isPrivateIp(ip)).toBe(true);
    },
  );

  it.each(["8.8.8.8", "2606:4700:4700::1111"])("allows public %s", (ip) => {
    expect(isPrivateIp(ip)).toBe(false);
  });
});

describe("isPublicUrl", () => {
  const resolveTo = (ips: string[]) => async () => ips;

  it("allows a host that resolves only to public IPs", async () => {
    expect(await isPublicUrl("https://amzn.to/x", resolveTo(["52.1.2.3"]))).toBe(true);
  });

  it("blocks a host that resolves to a private IP (DNS rebinding)", async () => {
    expect(await isPublicUrl("https://evil.example/x", resolveTo(["52.1.2.3", "10.0.0.5"]))).toBe(false);
  });

  it.each(["http://localhost:3000", "http://127.0.0.1/", "file:///etc/passwd", "https://user:pass@amzn.to/x", "lixo"])(
    "blocks %s",
    async (url) => {
      expect(await isPublicUrl(url, resolveTo(["52.1.2.3"]))).toBe(false);
    },
  );
});
