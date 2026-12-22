// Tests for the paste-a-key providers: what each one is, that a key is checked before it is
// saved, and that a provider that refuses web pages is offered only through a relay.
// No network: fetch is faked.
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
});

const {
  keyProvider, keyProviders, openai, anthropic, gemini, xai, deepseek, fireworks, cerebras,
  headersFor, connectWithKey, availability, createStore, providerForKey, openrouter, nanogpt, defaultProviders,
} = await import("../src/headless.js");

const reply = (status, body = {}) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("the ten paste-a-key providers", () => {
  test("seven, each with an id, an OpenAI-compatible router, a model and where to make a key", () => {
    const all = keyProviders();
    expect(all.map((p) => p.id)).toEqual(["openai", "anthropic", "gemini", "xai", "deepseek", "fireworks", "cerebras"]);
    for (const p of all) {
      expect(p.kind).toBe("key");
      expect(p.router).toMatch(/^https:\/\/[^/]+\/.+/);
      expect(p.model).toBeTruthy();
      expect(p.keyUrl).toMatch(/^https:\/\//);
    }
    expect(defaultProviders().some((p) => p.kind === "key")).toBe(false);
  });

  test("a provider that refuses web pages is off unless the site has a relay; none of the built-in ones does", () => {
    const serverOnly = (relay) => keyProvider({ id: "acme", name: "Acme", router: "https://api.acme.ai/v1", model: "m", keyUrl: "https://acme.ai/keys", browser: false, relay });
    expect(availability(serverOnly())).toEqual({ ok: false, reason: "server_only" });
    const relayed = serverOnly("https://news.example.org/api/llm/");
    expect(availability(relayed).ok).toBe(true);
    expect(relayed.router).toBe("https://news.example.org/api/llm");
    expect(relayed.relayed).toBe(true);
    expect(keyProviders().some((p) => p.browser === false)).toBe(false);
    for (const make of [openai, anthropic, gemini, xai, deepseek, fireworks, cerebras]) expect(availability(make()).ok).toBe(true);
  });

  test("Anthropic's browser header goes with every request to it", () => {
    const providers = keyProviders();
    expect(headersFor({ key: "sk-ant-abc", router: "https://api.anthropic.com/v1" }, providers)).toEqual({
      "Content-Type": "application/json", Authorization: "Bearer sk-ant-abc", "anthropic-dangerous-direct-browser-access": "true",
    });
    expect(headersFor({ key: "sk-abc", router: "https://api.openai.com/v1/" }, providers)).toEqual({ "Content-Type": "application/json", Authorization: "Bearer sk-abc" });
  });

  test("the longest key prefix wins", () => {
    const providers = [openai(), openrouter(), nanogpt(), anthropic()];
    expect(providerForKey(providers, "sk-or-v1-abc")?.id).toBe("openrouter");
    expect(providerForKey(providers, "sk-nano-abc")?.id).toBe("nanogpt");
    expect(providerForKey(providers, "sk-ant-api03-abc")?.id).toBe("anthropic");
    expect(providerForKey(providers, "sk-proj-abc")?.id).toBe("openai");
  });

  test("keyProvider needs an id, a name, a router and keyUrl", () => {
    expect(() => keyProvider({ id: "x", name: "X" })).toThrow();
  });
});

describe("connectWithKey", () => {
  test("a key the provider accepts is saved, selected and pinned to the tab, with the model list", async () => {
    const seen = [];
    const fetch = async (url, init) => { seen.push({ url, init }); return reply(200, { data: [{ id: "claude-haiku-4-5-20251001" }, { id: "claude-sonnet-4-6" }] }); };
    const store = createStore();
    const r = await connectWithKey(anthropic(), "  sk-ant-api03-secret  ", { store, fetch });
    expect(r.status).toBe("connected");
    expect(r.models).toEqual(["claude-haiku-4-5-20251001", "claude-sonnet-4-6"]);
    expect(seen[0].url).toBe("https://api.anthropic.com/v1/models");
    expect(seen[0].init.headers).toEqual({ "anthropic-dangerous-direct-browser-access": "true", Authorization: "Bearer sk-ant-api03-secret" });
    expect(store.active()).toEqual({ key: "sk-ant-api03-secret", router: "https://api.anthropic.com/v1", model: "claude-haiku-4-5-20251001" });
    expect(store.load().profiles[0].provider).toBe("anthropic");
  });

  test("a refused key, a provider out of reach or a key from another provider is not saved", async () => {
    const store = createStore();
    expect((await connectWithKey(openai(), "sk-bad", { store, fetch: async () => reply(401) })).code).toBe("key_refused");
    expect((await connectWithKey(openai(), "sk-x", { store, fetch: async () => { throw new TypeError("Failed to fetch"); } })).code).toBe("key_unreachable");
    expect((await connectWithKey(openai(), "sk-x", { store, fetch: async () => reply(500) })).code).toBe("key_http");
    const serverOnly = keyProvider({ id: "acme", name: "Acme", router: "https://api.acme.ai/v1", model: "m", keyUrl: "https://acme.ai/keys", browser: false });
    expect((await connectWithKey(serverOnly, "acme_x", { store, fetch: async () => reply(200, { data: [] }) })).code).toBe("server_only");
    expect((await connectWithKey(xai(), "sk-not-xai", { store, fetch: async () => reply(200) })).code).toBe("key_prefix");
    expect((await connectWithKey(xai(), "", { store, fetch: async () => reply(200) })).code).toBe("key_empty");
    expect(store.load().profiles).toEqual([]);
  });
});
