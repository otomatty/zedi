import { describe, expect, it } from "vitest";
import { isPrecached } from "./precache.mjs";

describe("isPrecached", () => {
  it("keeps the app's hashed assets", () => {
    expect(isPrecached("assets/index-AbC123.js")).toBe(true);
    expect(isPrecached("assets/index-AbC123.css")).toBe(true);
  });

  it("leaves out the service worker, source maps and files outside assets/", () => {
    expect(isPrecached("sw.js")).toBe(false);
    expect(isPrecached("index.html")).toBe(false);
    expect(isPrecached("assets/index-AbC123.js.map")).toBe(false);
  });

  it("leaves out the three.js network scene chunk, whatever its hash", () => {
    expect(isPrecached("assets/authNetworkScene-Zx9_-1.js")).toBe(false);
    expect(isPrecached("assets/authNetworkScene-hash.js.map")).toBe(false);
  });

  it("does not drop other chunks that merely share a prefix or suffix", () => {
    expect(isPrecached("assets/authNetwork-AbC.js")).toBe(true);
    expect(isPrecached("assets/xauthNetworkScene-AbC.js")).toBe(true);
    expect(isPrecached("assets/authNetworkScene-AbC.css")).toBe(true);
  });
});
