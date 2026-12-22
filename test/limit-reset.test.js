// How often a key's spending limit starts over: read from OpenRouter, and suggested to any
// provider whose sign-in declares it. No network: fetch is faked.
import { beforeEach, describe, expect, test } from "bun:test";

class MemoryStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();
  globalThis.isSecureContext = true;
  globalThis.top = globalThis.self = globalThis;
  const u = new URL("https://news.example.org/story/1");
  globalThis.location = { href: u.href, origin: u.origin, protocol: u.protocol, host: u.host, hostname: u.hostname, pathname: u.pathname, search: "", hash: "", assign(next) { globalThis.__assigned = next; } };
});

const { createStore, normalizeProfile, LIMIT_RESETS } = await import("../src/store.js");
const { openrouter, pkceProvider } = await import("../src/providers.js");
const { checkSavedKey, keyOptionsFor, startRedirect, startSignIn } = await import("../src/connect.js");

const acme = (limitReset = { default: "monthly" }) => pkceProvider({
  id: "acme", name: "Acme", router: "https://api.acme.example/v1", model: "m",
  keyOptions: { limit: { default: "5" }, limitReset },
  authorize: ({ limit, limitReset: reset }) => `https://acme.example/auth?limit=${limit || ""}&reset=${reset || ""}`,
  exchange: async () => "k",
});

describe("limit reset period", () => {
  test("OpenRouter's key check reports how often the limit starts over", async () => {
    const o = openrouter();
    const fetch = async () => new Response(JSON.stringify({ data: { limit: 10, limit_remaining: 7, limit_reset: "weekly" } }), { status: 200 });
    expect(await checkSavedKey(o, { key: "sk-or-1", router: o.router }, { fetch })).toEqual({ valid: true, limit: "$10.00", remaining: "$7.00", limitReset: "weekly" });
    expect(await o.describeKey({ key: "sk-or-1", fetch })).toEqual({ limit: "$10.00", limitReset: "weekly" });
    const odd = async () => new Response(JSON.stringify({ data: { limit: 10, limit_reset: "hourly" } }), { status: 200 });
    expect((await checkSavedKey(o, { key: "sk-or-1", router: o.router }, { fetch: odd })).limitReset).toBe(undefined);
  });

  test("a reused OpenRouter key keeps the reset period the provider reported", async () => {
    const store = createStore();
    store.upsert({ provider: "openrouter", key: "sk-or-saved123456", router: "https://openrouter.ai/api/v1" });
    const fetch = async () => new Response(JSON.stringify({ data: { limit: 2, limit_reset: "daily" } }), { status: 200 });
    const r = await startSignIn(openrouter(), { store, fetch }).done;
    expect(r.reused).toBe(true);
    expect(store.load().profiles[0].limitReset).toBe("daily");
  });

  test("the store keeps only known periods", () => {
    expect(LIMIT_RESETS).toEqual(["daily", "weekly", "monthly"]);
    expect(normalizeProfile({ key: "k", router: "https://a.example", limitReset: "monthly" }).limitReset).toBe("monthly");
    expect(normalizeProfile({ key: "k", router: "https://a.example", limitReset: "yearly" }).limitReset).toBe(undefined);
  });

  test("suggested only to a provider that declares it, only with a limit, only a period it takes", async () => {
    expect(keyOptionsFor(acme())).toEqual({ limit: "5", limitReset: "monthly" });
    expect(keyOptionsFor(acme(), { limitReset: "daily" })).toEqual({ limit: "5", limitReset: "daily" });
    expect(keyOptionsFor(acme(), { limit: "", limitReset: "daily" })).toEqual({});
    expect(keyOptionsFor(acme({ choices: ["monthly"] }), { limitReset: "daily" })).toEqual({ limit: "5" });
    expect(keyOptionsFor(openrouter({ limit: "3" }), { limitReset: "daily" })).toEqual({ limit: "3" });
    await startRedirect(acme(), { limitReset: "weekly" });
    expect(globalThis.__assigned).toBe("https://acme.example/auth?limit=5&reset=weekly");
    await startRedirect(openrouter({ limit: "3" }), { limitReset: "weekly" });
    expect(new URL(globalThis.__assigned).searchParams.has("limit_reset")).toBe(false);
  });
});
