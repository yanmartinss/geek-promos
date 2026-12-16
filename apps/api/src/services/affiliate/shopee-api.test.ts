import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { shopeeSignature } from "./shopee-api.js";

describe("shopeeSignature", () => {
  it("is sha256 of appId + timestamp + payload + secret", () => {
    const payload = '{"query":"x"}';
    const expected = createHash("sha256").update(`123${1700000000}${payload}segredo`).digest("hex");
    expect(shopeeSignature({ appId: "123", secret: "segredo" }, 1700000000, payload)).toBe(expected);
  });
});
