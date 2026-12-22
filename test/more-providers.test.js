// Tests for the optional providers: what each sign-in sends, what it keeps, and that none
// of them is on by default. No network: fetch is faked.
import { beforeEach, describe, expect, test } from "bun:test";

class MemoryStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

function setPage(href) {
  const u = new URL(href);
  globalThis.location = {
    href: u.href, origin: u.origin, protocol: u.protocol, host: u.host, hostname: u.hostname,
    pathname: u.pathname, search: u.search, hash: u.hash,
    assign(next) { globalThis.__assigned = next; },
  };
  globalThis.history = {
    state: null,
    replaceState(_s, _t, addr) {
      const n = new URL(addr, globalThis.location.origin);
      Object.assign(globalThis.location, { pathname: n.pathname, search: n.search, hash: n.hash, href: n.href });
    },
  };
}

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();
  globalThis.isSecureContext = true;
  globalThis.top = globalThis.self = globalThis;
  setPage("https://news.example.org/story/1?x=1");
});

const { createStore } = await import("../src/store.js");
const { defaultProviders } = await import("../src/providers.js");
const { nanogpt, poe, huggingface, pollinations, moreProviders } = await import("../src/more-providers.js");
const { startRedirect, finishSignIn, keyOptionsFor, checkSavedKey, revokeKey, startSignIn } = await import("../src/connect.js");

// Start a same-tab sign-in, come back with a code, and finish it with a fake token endpoint.
async function signInWith(provider, reply, opts = {}) {
  await startRedirect(provider, opts);
  const authorize = new URL(globalThis.__assigned);
  const pending = JSON.parse(sessionStorage.getItem("connect-llm-provider-pending-v1"));
  setPage(`https://news.example.org/story/1?code=abc&state=${pending.state}`);
  let sent = null;
  const fakeFetch = async (url, init) => { sent = { url, init, body: String(init.body) }; return new Response(JSON.stringify(reply), { status: 200 }); };
  const store = createStore();
  const result = await finishSignIn({ providers: [provider], store, fetch: fakeFetch });
  return { authorize, pending, sent, result, store };
}

describe("optional providers", () => {
  test("none is on by default", () => {
    const ids = defaultProviders().map((p) => p.id);
    expect(ids).toEqual(["otari", "openrouter"]);
    expect(moreProviders().map((p) => p.id)).toEqual(["nanogpt", "pollinations"]);
  });

  test("Poe and Hugging Face need the site's client ID", () => {
    expect(() => poe()).toThrow("client ID");
    expect(() => huggingface({})).toThrow("client ID");
  });
});

describe("NanoGPT", () => {
  test("sign-in sends PKCE and the api.use scope, and the code is swapped for an sk-nano key", async () => {
    const { authorize, pending, sent, result, store } = await signInWith(nanogpt(), { key: "sk-nano-abc123456", access_token: "sk-nano-abc123456" }, { siteName: "News" });
    expect(authorize.origin + authorize.pathname).toBe("https://nano-gpt.com/auth");
    expect(authorize.searchParams.get("callback_url")).toBe("https://news.example.org/story/1");
    expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorize.searchParams.get("scope")).toContain("api.use");
    expect(authorize.searchParams.get("client_name")).toBe("News (news.example.org)");
    expect(authorize.toString()).not.toContain(pending.verifier);
    expect(sent.url).toBe("https://nano-gpt.com/api/v1/auth/keys");
    expect(JSON.parse(sent.body)).toEqual({ grant_type: "authorization_code", code: "abc", code_verifier: pending.verifier });
    expect(result.status).toBe("connected");
    expect(store.active()).toEqual({ key: "sk-nano-abc123456", router: "https://api.nano-gpt.com/api/v1", model: "minimax/minimax-m2.7" });
  });

  test("a key can revoke itself", async () => {
    let sent = null;
    const ok = await revokeKey(nanogpt(), { key: "sk-nano-old" }, { fetch: async (url, init) => { sent = { url, body: String(init.body) }; return new Response("", { status: 200 }); } });
    expect(ok).toBe(true);
    expect(sent.url).toBe("https://nano-gpt.com/oauth/revoke");
    expect(sent.body).toContain("token=sk-nano-old");
  });

  test("takes no limit from the site: the visitor sets the cap on NanoGPT", () => {
    expect(keyOptionsFor(nanogpt(), { limit: "5", expiration: "7-days" })).toEqual({});
  });
});

describe("Poe", () => {
  test("sign-in sends the registered client ID and keeps the key's expiry", async () => {
    const before = Date.now();
    const { authorize, sent, result, store } = await signInWith(poe({ clientId: "client_news" }), { api_key: "poe-key-123456", api_key_expires_in: 3600 });
    expect(authorize.origin + authorize.pathname).toBe("https://poe.com/oauth/authorize");
    expect(authorize.searchParams.get("client_id")).toBe("client_news");
    expect(authorize.searchParams.get("scope")).toBe("apikey:create");
    expect(authorize.searchParams.get("redirect_uri")).toBe("https://news.example.org/story/1");
    expect(sent.url).toBe("https://api.poe.com/token");
    expect(sent.body).toContain("client_id=client_news");
    expect(sent.body).toContain("grant_type=authorization_code");
    expect(result.status).toBe("connected");
    const saved = store.load().profiles[0];
    expect(saved.router).toBe("https://api.poe.com/v1");
    const exp = Date.parse(saved.expiresAt);
    expect(exp >= before + 3600_000 && exp <= Date.now() + 3600_000).toBe(true);
  });

  test("a key with no expiry keeps none", async () => {
    const { store } = await signInWith(poe({ clientId: "c" }), { api_key: "poe-key-123456", api_key_expires_in: null });
    expect(store.load().profiles[0].expiresAt).toBeFalsy();
  });

  test("an expired saved key is not reused: Connect opens a sign-in", async () => {
    const store = createStore();
    store.upsert({ provider: "poe", key: "poe-old-123456", router: "https://api.poe.com/v1", expiresAt: new Date(Date.now() - 1000).toISOString() });
    expect((await checkSavedKey(poe({ clientId: "c" }), store.load().profiles[0])).valid).toBe(false);
  });
});

describe("Hugging Face", () => {
  test("asks for inference-api with the registered client and keeps the token's lifetime", async () => {
    const { authorize, sent, result, store } = await signInWith(huggingface({ clientId: "hf-client" }), { access_token: "hf_oauth_abc123456", expires_in: 28800, token_type: "bearer" });
    expect(authorize.origin + authorize.pathname).toBe("https://huggingface.co/oauth/authorize");
    expect(authorize.searchParams.get("scope").split(" ")).toContain("inference-api");
    expect(authorize.searchParams.get("client_id")).toBe("hf-client");
    expect(sent.url).toBe("https://huggingface.co/oauth/token");
    expect(sent.body).toContain("client_id=hf-client");
    expect(result.status).toBe("connected");
    const saved = store.load().profiles[0];
    expect(saved.router).toBe("https://router.huggingface.co/v1");
    expect(Date.parse(saved.expiresAt) > Date.now()).toBe(true);
  });

  test("a saved token is checked with the Hub, not the open model list", async () => {
    const hf = huggingface({ clientId: "c" });
    let asked = "";
    const refused = await hf.checkKey({ key: "t", fetch: async (url) => { asked = url; return new Response("", { status: 401 }); } });
    expect(asked).toBe("https://huggingface.co/oauth/userinfo");
    expect(refused.valid).toBe(false);
    expect((await hf.checkKey({ key: "t", fetch: async () => new Response("{}", { status: 200 }) })).valid).toBe(true);
    expect((await hf.checkKey({ key: "t", fetch: async () => { throw new Error("offline"); } })).valid).toBe(null);
  });
});

describe("Pollinations", () => {
  test("suggests a pollen budget (at most 10) and an expiry in days", async () => {
    const p = pollinations();
    expect(keyOptionsFor(p)).toEqual({ limit: "5", expiration: "7-days" });
    expect(keyOptionsFor(p, { limit: "25", expiration: "1-hour" })).toEqual({ limit: "10" });
    expect(p.keyOptions.limit.unit).toBe("pollen");
    await startRedirect(p, { limit: "3", expiration: "30-days" });
    const url = new URL(globalThis.__assigned);
    expect(url.origin + url.pathname).toBe("https://enter.pollinations.ai/authorize");
    expect(url.searchParams.get("budget")).toBe("3");
    expect(url.searchParams.get("expiry")).toBe("30");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.has("client_id")).toBe(false);
  });

  test("with an App Key, it is sent as client ID; the key and its expiry are kept", async () => {
    const { authorize, sent, result, store } = await signInWith(pollinations({ clientId: "pk_news" }), { access_token: "sk_abc123456", token_type: "bearer", expires_in: 604800 });
    expect(authorize.searchParams.get("client_id")).toBe("pk_news");
    expect(sent.url).toBe("https://enter.pollinations.ai/api/oauth/token");
    expect(sent.body).toContain("client_id=pk_news");
    expect(result.status).toBe("connected");
    const saved = store.load().profiles[0];
    expect(saved.router).toBe("https://gen.pollinations.ai/v1");
    expect(Date.parse(saved.expiresAt) - Date.now() > 6 * 86400_000).toBe(true);
  });

  test("a saved key that still works is reused: no new sign-in", async () => {
    const store = createStore();
    store.upsert({ provider: "pollinations", key: "sk_saved123456", router: "https://gen.pollinations.ai/v1" });
    const r = await startSignIn(pollinations(), { store, fetch: async () => new Response("{}", { status: 200 }) }).done;
    expect(r.status).toBe("connected");
    expect(r.reused).toBe(true);
  });
});

test("a provider that sends no key fails the exchange", async () => {
  const { result } = await signInWith(nanogpt(), { nothing: true });
  expect(result.status).toBe("failed");
  expect(result.code).toBe("exchange_failed");
});
