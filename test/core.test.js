// Tests for the headless parts: store, providers, sign-in finish, address checks.
// Run with `bun test` (or `node --test` after swapping the import).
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
  setPage("https://news.example.org/story/1?x=1#top");
});

const { createStore, keyHint } = await import("../src/store.js");
const { otari, openrouter, packetwraithPay, providerForKey } = await import("../src/providers.js");
const { startRedirect, startSignIn, finishSignIn, checkAddress, testConnection, startPopup, keyOptionsFor, savedKeyFor, checkSavedKey, revokeKey } = await import("../src/connect.js");
const { specChecks } = await import("../src/spec.js");
const { messageFor } = await import("../src/strings.js");

describe("store", () => {
  test("keeps the nsDeploy runtime's storage shape", () => {
    const store = createStore();
    const p = store.upsert({ name: "Home", key: "sk-1234567890", router: "https://llm.example.com/v1/", model: "m" });
    const raw = JSON.parse(localStorage.getItem("nsweb-byok-profiles-v1"));
    expect(raw.version).toBe(1);
    expect(raw.selectedId).toBe(p.id);
    expect(raw.profiles[0].router).toBe("https://llm.example.com/v1");
  });
  test("connecting the same provider twice updates one row", () => {
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_a", router: "https://api.otari.ai/api/v1" });
    store.upsert({ provider: "otari", key: "otk_b", router: "https://api.otari.ai/api/v1" });
    expect(store.load().profiles.length).toBe(1);
    expect(store.load().profiles[0].key).toBe("otk_b");
  });
  test("removing the setup in use clears the tab's copy", () => {
    const store = createStore();
    const p = store.upsert({ key: "k1234567890", router: "https://a.example/v1" });
    store.applyToTab(p);
    expect(sessionStorage.getItem("nsweb-byok-router")).toBe("https://a.example/v1");
    store.remove(p.id);
    expect(sessionStorage.getItem("nsweb-byok-router")).toBe(null);
    expect(store.active()).toBe(null);
  });
  test("clear forgets everything", () => {
    const store = createStore();
    store.upsert({ key: "k1", router: "https://a.example/v1" });
    store.clear();
    expect(store.load().profiles.length).toBe(0);
  });
  test("key hint shows at most four characters", () => {
    expect(keyHint("otk_abcdefghijkl")).toBe("…ijkl");
    expect(keyHint("short")).toBe("…");
    expect(keyHint("")).toBe("");
  });
});

describe("providers", () => {
  test("recognises pasted keys by prefix", () => {
    const list = [otari(), openrouter(), packetwraithPay({ app: "news" })];
    expect(providerForKey(list, "sk-or-v1-x").id).toBe("openrouter");
    expect(providerForKey(list, "otk_v1_eu_x").id).toBe("otari");
    expect(providerForKey(list, "bk_x").id).toBe("packetwraith-pay");
    expect(providerForKey(list, "xyz")).toBe(null);
  });
  test("an Otari EU key goes to the EU API", () => {
    const o = otari();
    expect(o.routerForKey("otk_v1_eu_abc")).toBe("https://eu.api.otari.ai/api/v1");
    expect(o.routerForKey("otk_v1_abc")).toBe("https://api.otari.ai/api/v1");
  });
  test("the wallet accepts only its own message for this app", () => {
    const w = packetwraithPay({ app: "news" });
    expect(w.origin).toBe("https://pay.packetwraith.site");
    expect(w.accept({ type: "billing:connected", app: "news", api_key: "bk_1" })).toBe("bk_1");
    expect(w.accept({ type: "billing:connected", app: "other", api_key: "bk_1" })).toBe(null);
    expect(w.accept({ type: "x", app: "news", api_key: "bk_1" })).toBe(null);
    const url = new URL(w.url({ siteOrigin: "https://news.example.org" }));
    expect(url.searchParams.get("connect")).toBe("news");
    expect(url.searchParams.get("origin")).toBe("https://news.example.org");
  });
});

describe("redirect sign-in", () => {
  test("start sends PKCE, state and the origin as client ID, never a key", async () => {
    const o = otari();
    await startRedirect(o, { regionId: "eu" });
    const url = new URL(globalThis.__assigned);
    expect(url.origin).toBe("https://eu.api.otari.ai");
    expect(url.searchParams.get("client_id")).toBe("https://news.example.org");
    expect(url.searchParams.get("redirect_uri")).toBe("https://news.example.org/story/1");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge").length).toBe(43);
    const pending = JSON.parse(sessionStorage.getItem("connect-llm-provider-pending-v1"));
    expect(pending.regionId).toBe("eu");
    expect(url.toString()).not.toContain(pending.verifier);
  });

  test("finish checks state and issuer, swaps the code and restores the address", async () => {
    const o = otari();
    await startRedirect(o, { regionId: "us" });
    const pending = JSON.parse(sessionStorage.getItem("connect-llm-provider-pending-v1"));
    setPage(`https://news.example.org/story/1?code=abc&state=${pending.state}&iss=https%3A%2F%2Fapi.otari.ai`);
    let sent = null;
    const fakeFetch = async (url, init) => { sent = { url, body: String(init.body) }; return new Response(JSON.stringify({ access_token: "otk_v1_new123456" }), { status: 200 }); };
    const store = createStore();
    const r = await finishSignIn({ providers: [o], store, fetch: fakeFetch });
    expect(r.status).toBe("connected");
    expect(sent.url).toBe("https://api.otari.ai/api/v1/oauth/apps/token");
    expect(sent.body).toContain(`code_verifier=${pending.verifier}`);
    expect(location.search).toBe("?x=1");
    expect(location.hash).toBe("#top");
    expect(store.active().key).toBe("otk_v1_new123456");
    expect(store.active().router).toBe("https://api.otari.ai/api/v1");
  });

  test("a reply from the wrong issuer is refused without a token request", async () => {
    const o = otari();
    await startRedirect(o, { regionId: "eu" });
    const pending = JSON.parse(sessionStorage.getItem("connect-llm-provider-pending-v1"));
    setPage(`https://news.example.org/story/1?code=abc&state=${pending.state}&iss=https%3A%2F%2Fapi.otari.ai`);
    let called = false;
    const r = await finishSignIn({ providers: [o], fetch: async () => { called = true; } });
    expect(r.status).toBe("failed");
    expect(called).toBe(false);
  });

  test("a wrong state is refused", async () => {
    const o = openrouter();
    await startRedirect(o);
    setPage("https://news.example.org/story/1?code=abc&state=forged");
    const r = await finishSignIn({ providers: [o], fetch: async () => { throw new Error("no"); } });
    expect(r.status).toBe("failed");
    expect(r.code).toBe("state_mismatch");
  });

  test("a page's own ?code= is left alone when no sign-in started", async () => {
    setPage("https://news.example.org/?code=page-own");
    const r = await finishSignIn({ providers: [otari()] });
    expect(r).toBe(null);
    expect(location.search).toBe("?code=page-own");
  });

  test("insecure pages cannot start a redirect sign-in", async () => {
    globalThis.isSecureContext = false;
    await expect(startRedirect(openrouter())).rejects.toThrow("insecure");
    const r = await startSignIn(openrouter()).done;
    expect(r.code).toBe("insecure");
  });

  test("cancelled sign-in reports cancelled", async () => {
    const o = otari();
    await startRedirect(o);
    setPage("https://news.example.org/story/1?error=access_denied");
    const r = await finishSignIn({ providers: [o] });
    expect(r.status).toBe("cancelled");
    expect(r.code).toBe("denied");
  });
});

describe("popup sign-in", () => {
  test("takes the key only from the wallet's origin and window", async () => {
    const w = packetwraithPay({ app: "news" });
    const listeners = [];
    const fakeWin = { closed: false };
    globalThis.open = () => fakeWin;
    globalThis.addEventListener = (t, f) => listeners.push(f);
    globalThis.removeEventListener = () => {};
    const store = createStore();
    const p = startPopup(w, { store });
    listeners.forEach((f) => f({ origin: "https://evil.example", source: fakeWin, data: { type: "billing:connected", app: "news", api_key: "bk_evil" } }));
    listeners.forEach((f) => f({ origin: "https://pay.packetwraith.site", source: fakeWin, data: { type: "billing:connected", app: "news", api_key: "bk_good1234" } }));
    const r = await p;
    expect(r.status).toBe("connected");
    expect(store.active().key).toBe("bk_good1234");
    expect(store.active().router).toBe("https://llm.packetwraith.site/v1");
  });
  test("a blocked popup says so", async () => {
    globalThis.open = () => null;
    const r = await startPopup(packetwraithPay({ app: "news" }));
    expect(r.code).toBe("popup_blocked");
  });
});

describe("own model", () => {
  test("address checks", () => {
    expect(checkAddress("https://llm.example.com/v1/").url).toBe("https://llm.example.com/v1");
    expect(checkAddress("http://localhost:11434/v1").ok).toBe(true);
    expect(checkAddress("http://192.168.1.20:8080/v1").reason).toBe("mixed");
    expect(checkAddress("https://x.example/v1?api_key=abc").reason).toBe("key-in-url");
    expect(checkAddress("https://x.example/sk-secret", { key: "sk-secret" }).reason).toBe("key-in-url");
    expect(checkAddress("ftp://x").reason).toBe("scheme");
    expect(checkAddress("").reason).toBe("empty");
  });
  test("test lists models and sends the key only as a header", async () => {
    let seen;
    const r = await testConnection("https://llm.example.com/v1", "sk-1", {
      fetch: async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ data: [{ id: "b" }, { id: "a" }] }), { status: 200 }); },
    });
    expect(r.ok).toBe(true);
    expect(r.models).toEqual(["a", "b"]);
    expect(seen.url).toBe("https://llm.example.com/v1/models");
    expect(seen.init.headers.Authorization).toBe("Bearer sk-1");
    expect(seen.url).not.toContain("sk-1");
  });
  test("401 is a refusal", async () => {
    const r = await testConnection("https://x/v1", "k", { fetch: async () => new Response("", { status: 401 }) });
    expect(r.reason).toBe("refused");
  });
  test("no answer in time is a timeout; a failed request is unreachable", async () => {
    const slow = async () => { throw Object.assign(new Error("signal timed out"), { name: "TimeoutError" }); };
    expect((await testConnection("https://x/v1", "k", { fetch: slow })).reason).toBe("timeout");
    expect((await testConnection("https://x/v1", "k", { fetch: async () => { throw new TypeError("Failed to fetch"); } })).reason).toBe("unreachable");
  });
});

describe("sign-in in a new window", () => {
  function fakeChannelBus() {
    const chans = [];
    globalThis.BroadcastChannel = class {
      constructor(name) { this.name = name; chans.push(this); }
      postMessage(data) { for (const c of chans) if (c !== this && c.name === this.name && c.onmessage) queueMicrotask(() => c.onmessage({ data })); }
      close() { const i = chans.indexOf(this); if (i >= 0) chans.splice(i, 1); }
    };
  }

  test("the window hands the code to the tab that started it, which saves the key", async () => {
    fakeChannelBus();
    const win = { location: { href: "" }, closed: false, close() { this.closed = true; } };
    globalThis.open = () => win;
    globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
    const o = otari();
    const store = createStore();
    const fakeFetch = async () => new Response(JSON.stringify({ access_token: "otk_v1_fromwindow99" }), { status: 200 });
    const handle = startSignIn(o, { regionId: "us", store, fetch: fakeFetch });
    await new Promise((r) => setTimeout(r, 20));
    const sent = new URL(win.location.href);
    expect(sent.origin).toBe("https://api.otari.ai");
    const state = sent.searchParams.get("state");
    expect(state.startsWith("bcp.")).toBe(true);
    // The provider sends the window back to this site; its page runs finishSignIn().
    const opener = { location: globalThis.location };
    setPage(`https://news.example.org/story/1?code=c1&state=${encodeURIComponent(state)}&iss=https%3A%2F%2Fapi.otari.ai`);
    globalThis.close = () => {};
    const relayed = await finishSignIn({ providers: [o], store, relayWaitMs: 500 });
    expect(relayed.status).toBe("relayed");
    expect(location.search).toBe("?x=1");
    const r = await handle.done;
    expect(r.status).toBe("connected");
    expect(store.active().key).toBe("otk_v1_fromwindow99");
    void opener;
  });

  test("cancel stops waiting and forgets the sign-in", async () => {
    fakeChannelBus();
    globalThis.open = () => ({ location: { href: "" }, close() {} });
    const handle = startSignIn(openrouter());
    await new Promise((r) => setTimeout(r, 10));
    handle.cancel();
    const r = await handle.done;
    expect(r.code).toBe("cancelled");
    expect(sessionStorage.getItem("connect-llm-provider-pending-v1")).toBe(null);
  });

  test("a blocked window falls back to this tab", async () => {
    globalThis.open = () => null;
    globalThis.__assigned = "";
    startSignIn(openrouter());
    await new Promise((r) => setTimeout(r, 30));
    expect(new URL(globalThis.__assigned).origin).toBe("https://openrouter.ai");
    const pending = JSON.parse(sessionStorage.getItem("connect-llm-provider-pending-v1"));
    expect(pending.mode).toBe("redirect");
  });
});

describe("OpenRouter's reply", () => {
  function fakeChannelBus() {
    const chans = [];
    globalThis.BroadcastChannel = class {
      constructor(name) { this.name = name; chans.push(this); }
      postMessage(data) { for (const c of chans) if (c !== this && c.name === this.name && c.onmessage) queueMicrotask(() => c.onmessage({ data })); }
      close() { const i = chans.indexOf(this); if (i >= 0) chans.splice(i, 1); }
    };
  }
  const keyReply = async () => new Response(JSON.stringify({ key: "sk-or-v1-fromwindow1234" }), { status: 200 });

  // OpenRouter sends the visitor to callback_url with ?code= appended to the callback URL's
  // own query, and drops a top-level state.
  function openrouterReturn(authorizeUrl, code) {
    const cb = new URL(new URL(authorizeUrl).searchParams.get("callback_url"));
    cb.searchParams.set("code", code);
    return cb.href;
  }

  test("the state rides inside callback_url, not beside it", async () => {
    const url = new URL(await openrouter().authorize({ challenge: "ch", state: "bcp.abc123", redirectUri: "https://news.example.org/story/1", keyLabel: "News" }));
    expect(url.searchParams.get("state")).toBe(null);
    const cb = new URL(url.searchParams.get("callback_url"));
    expect(cb.origin + cb.pathname).toBe("https://news.example.org/story/1");
    expect(cb.searchParams.get("state")).toBe("bcp.abc123");
  });

  test("the sign-in window comes back, hands the code over and the opening tab saves the key", async () => {
    fakeChannelBus();
    const win = { location: { href: "" }, closed: false, close() { this.closed = true; } };
    globalThis.open = () => win;
    globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
    const o = openrouter();
    const store = createStore();
    const handle = startSignIn(o, { store, fetch: keyReply, reuse: false });
    await new Promise((r) => setTimeout(r, 20));
    expect(new URL(win.location.href).origin).toBe("https://openrouter.ai");
    setPage(openrouterReturn(win.location.href, "or1"));
    globalThis.close = () => {};
    const relayed = await finishSignIn({ providers: [o], store, relayWaitMs: 500 });
    expect(relayed.status).toBe("relayed");
    expect(location.search).toBe("?x=1");
    const r = await handle.done;
    expect(r.status).toBe("connected");
    expect(store.active().key).toBe("sk-or-v1-fromwindow1234");
    expect(win.closed).toBe(true);
  });

  test("a reply with no state at all still reaches the tab that started the sign-in", async () => {
    fakeChannelBus();
    const win = { location: { href: "" }, closed: false, close() { this.closed = true; } };
    globalThis.open = () => win;
    globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
    const o = openrouter();
    const store = createStore();
    const handle = startSignIn(o, { store, fetch: keyReply, reuse: false });
    await new Promise((r) => setTimeout(r, 20));
    // The window holds the browser's copy of the opening tab's sessionStorage.
    setPage("https://news.example.org/story/1?code=or2");
    globalThis.close = () => {};
    const relayed = await finishSignIn({ providers: [o], store, relayWaitMs: 500 });
    expect(relayed.status).toBe("relayed");
    const r = await handle.done;
    expect(r.status).toBe("connected");
    expect(win.closed).toBe(true);
  });

  test("a same-tab sign-in that comes back with no state is finished", async () => {
    globalThis.open = () => null;
    const o = openrouter();
    const store = createStore();
    startSignIn(o, { store, reuse: false });
    await new Promise((r) => setTimeout(r, 30));
    setPage("https://news.example.org/story/1?code=or3");
    const r = await finishSignIn({ providers: [o], store, fetch: keyReply });
    expect(r.status).toBe("connected");
    expect(location.search).toBe("?x=1");
  });

  test("a stateless reply is not accepted for a provider that sends the state back", async () => {
    globalThis.open = () => null;
    const o = otari();
    startSignIn(o, { regionId: "us", reuse: false });
    await new Promise((r) => setTimeout(r, 30));
    setPage("https://news.example.org/story/1?code=abc&iss=https%3A%2F%2Fapi.otari.ai");
    const r = await finishSignIn({ providers: [o], fetch: async () => { throw new Error("must not swap"); } });
    expect(r.status).toBe("failed");
    expect(r.code).toBe("state_mismatch");
  });
});

describe("a sign-in window cut off from the tab that opened it", () => {
  // Two tabs of one site: localStorage is shared, sessionStorage is each tab's own, and a
  // "storage" event reaches the other tab. No BroadcastChannel, no window.opener.
  function twoTabs() {
    const listeners = new Set();
    class SharedStorage extends MemoryStorage {
      setItem(k, v) { const old = this.getItem(k); super.setItem(k, v); for (const f of [...listeners]) queueMicrotask(() => f({ key: k, oldValue: old, newValue: String(v) })); }
      removeItem(k) { const old = this.getItem(k); super.removeItem(k); for (const f of [...listeners]) queueMicrotask(() => f({ key: k, oldValue: old, newValue: null })); }
    }
    globalThis.localStorage = new SharedStorage();
    globalThis.BroadcastChannel = undefined;
    globalThis.opener = null;
    globalThis.addEventListener = (t, f) => { if (t === "storage") listeners.add(f); };
    globalThis.removeEventListener = (t, f) => listeners.delete(f);
    const openerSession = new MemoryStorage();
    globalThis.sessionStorage = openerSession;
    return { openerSession, listeners };
  }

  test("the pending sign-in is saved before the window opens, so a copied sessionStorage holds it", async () => {
    let atOpen = null;
    globalThis.open = () => { atOpen = sessionStorage.getItem("connect-llm-provider-pending-v1"); return { location: { href: "" }, close() {} }; };
    startSignIn(otari(), { regionId: "us", reuse: false });
    expect(JSON.parse(atOpen).mode).toBe("popup");
    expect(JSON.parse(atOpen).verifier.length).toBe(43);
  });

  test("the window is recognised and hands the code back through localStorage, and the opening tab closes it", async () => {
    const { openerSession } = twoTabs();
    const win = { location: { href: "" }, closed: false, close() { this.closed = true; } };
    globalThis.open = () => win;
    const o = otari();
    const store = createStore();
    const fakeFetch = async () => new Response(JSON.stringify({ access_token: "otk_v1_viastorage1" }), { status: 200 });
    const handle = startSignIn(o, { regionId: "us", store, fetch: fakeFetch, reuse: false });
    await new Promise((r) => setTimeout(r, 20));
    const state = new URL(win.location.href).searchParams.get("state");
    // The window: a fresh sessionStorage (the browser copied nothing).
    globalThis.sessionStorage = new MemoryStorage();
    setPage(`https://news.example.org/story/1?code=c9&state=${encodeURIComponent(state)}&iss=https%3A%2F%2Fapi.otari.ai`);
    globalThis.close = () => {};
    const relayed = await finishSignIn({ providers: [o], store, relayWaitMs: 500, fetch: async () => { throw new Error("the window must not swap the code"); } });
    expect(relayed.status).toBe("relayed");
    expect(relayed.closed).toBe(false);
    // The code left the window's address before anything else.
    expect(location.search).toBe("");
    globalThis.sessionStorage = openerSession;
    const r = await handle.done;
    expect(r.status).toBe("connected");
    expect(store.active().key).toBe("otk_v1_viastorage1");
    expect(win.closed).toBe(true);
    expect(localStorage.getItem("connect-llm-provider-reply-v1")).toBe(null);
    expect(localStorage.getItem("connect-llm-provider-windows-v1")).toBe(null);
  });

  test("with the opening tab gone, the window finishes the sign-in itself", async () => {
    const { listeners } = twoTabs();
    const win = { location: { href: "" }, close() {} };
    globalThis.open = () => win;
    const o = otari();
    startSignIn(o, { regionId: "us", reuse: false });
    await new Promise((r) => setTimeout(r, 20));
    const state = new URL(win.location.href).searchParams.get("state");
    // The window got a copy of the opening tab's sessionStorage; that tab has closed.
    const copy = new MemoryStorage();
    copy.setItem("connect-llm-provider-pending-v1", sessionStorage.getItem("connect-llm-provider-pending-v1"));
    listeners.clear(); // the opening tab is gone
    globalThis.sessionStorage = copy;
    setPage(`https://news.example.org/story/1?code=c2&state=${encodeURIComponent(state)}&iss=https%3A%2F%2Fapi.otari.ai`);
    const store = createStore();
    const r = await finishSignIn({ providers: [o], store, relayWaitMs: 50, fetch: async () => new Response(JSON.stringify({ access_token: "otk_v1_alone12345" }), { status: 200 }) });
    expect(r.status).toBe("connected");
    expect(store.active().key).toBe("otk_v1_alone12345");
  });
});

describe("reusing a saved key", () => {
  test("a working saved key is used again: no window, no new key", async () => {
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_v1_kept123456", router: "https://api.otari.ai/api/v1", model: "m" }, { select: false });
    let opened = false;
    globalThis.open = () => { opened = true; return null; };
    const r = await startSignIn(otari(), { regionId: "us", store, fetch: async () => new Response(JSON.stringify({ data: [] }), { status: 200 }) }).done;
    expect(r.status).toBe("connected");
    expect(r.reused).toBe(true);
    expect(opened).toBe(false);
    expect(store.active().key).toBe("otk_v1_kept123456");
  });

  test("an EU key is not reused for the US account", () => {
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_v1_eu_x123456", router: "https://eu.api.otari.ai/api/v1" }, { select: false });
    expect(savedKeyFor(otari(), { store, regionId: "us" })).toBe(null);
    expect(savedKeyFor(otari(), { store, regionId: "eu" }).key).toBe("otk_v1_eu_x123456");
  });

  test("a refused saved key is removed and the result says so", async () => {
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_v1_gone123456", router: "https://api.otari.ai/api/v1" }, { select: false });
    const r = await startSignIn(otari(), { regionId: "us", store, fetch: async () => new Response("", { status: 401 }) }).done;
    expect(r.code).toBe("saved_key_invalid");
    expect(store.load().profiles.length).toBe(0);
    expect(messageFor("saved_key_invalid", { name: "Otari" })).toContain("no longer works");
  });

  test("offline, the saved key is still used", async () => {
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_v1_maybe12345", router: "https://api.otari.ai/api/v1" }, { select: false });
    const r = await startSignIn(otari(), { store, fetch: async () => { throw new TypeError("offline"); } }).done;
    expect(r.reused).toBe(true);
  });

  test("reuse: false always opens a sign-in", async () => {
    const store = createStore();
    store.upsert({ provider: "openrouter", key: "sk-or-kept1234567", router: "https://openrouter.ai/api/v1" }, { select: false });
    const win = { location: { href: "" }, close() {} };
    globalThis.open = () => win;
    startSignIn(openrouter(), { store, reuse: false });
    await new Promise((r) => setTimeout(r, 20));
    expect(new URL(win.location.href).origin).toBe("https://openrouter.ai");
  });

  test("OpenRouter: an expired or spent key is not reused; limit and expiry are kept", async () => {
    const o = openrouter();
    const info = (data) => async () => new Response(JSON.stringify({ data }), { status: 200 });
    expect((await checkSavedKey(o, { key: "sk-or-1", router: o.router }, { fetch: info({ limit: 5, limit_remaining: 0 }) })).valid).toBe(false);
    expect((await checkSavedKey(o, { key: "sk-or-1", router: o.router }, { fetch: info({ expires_at: "2001-01-01T00:00:00Z" }) })).valid).toBe(false);
    const ok = await checkSavedKey(o, { key: "sk-or-1", router: o.router }, { fetch: info({ limit: 5, limit_remaining: 4.5, expires_at: "2099-01-01T00:00:00Z" }) });
    expect(ok).toEqual({ valid: true, limit: "$5.00", remaining: "$4.50", expiresAt: "2099-01-01T00:00:00Z" });
    expect((await checkSavedKey(o, { key: "sk-or-1", router: o.router }, { fetch: async () => new Response("", { status: 401 }) })).valid).toBe(false);
  });

  test("a new Otari key that replaces a saved one revokes the old one", async () => {
    const o = otari();
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_v1_old1234567", router: "https://api.otari.ai/api/v1" });
    await startRedirect(o, { regionId: "us" });
    const pending = JSON.parse(sessionStorage.getItem("connect-llm-provider-pending-v1"));
    setPage(`https://news.example.org/story/1?code=abc&state=${pending.state}&iss=https%3A%2F%2Fapi.otari.ai`);
    const calls = [];
    const fakeFetch = async (url, init) => {
      calls.push({ url, body: String(init.body) });
      return url.endsWith("/token") ? new Response(JSON.stringify({ access_token: "otk_v1_new7654321" }), { status: 200 }) : new Response("", { status: 200 });
    };
    await finishSignIn({ providers: [o], store, fetch: fakeFetch });
    expect(store.load().profiles.length).toBe(1);
    expect(store.active().key).toBe("otk_v1_new7654321");
    const revoke = calls.find((c) => c.url === "https://api.otari.ai/api/v1/oauth/apps/revoke");
    expect(revoke.body).toContain("token=otk_v1_old1234567");
    expect(await revokeKey(openrouter(), { key: "sk-or-x" })).toBe(false);
  });
});

describe("spending limit and expiry for the new key", () => {
  test("only values the provider takes are suggested", () => {
    const o = otari();
    expect(keyOptionsFor(o)).toEqual({ limit: "5", expiration: "30-days" });
    expect(keyOptionsFor(o, { limit: "$12.345", expiration: "7-days" })).toEqual({ limit: "12.35", expiration: "7-days" });
    expect(keyOptionsFor(o, { limit: "", expiration: "forever" })).toEqual({});
    expect(keyOptionsFor(o, { limit: -1 })).toEqual({ expiration: "30-days" });
    expect(keyOptionsFor(otari({ limit: null, expiration: null }))).toEqual({});
    expect(keyOptionsFor(openrouter())).toEqual({});
    expect(keyOptionsFor(packetwraithPay({ app: "news" }), { limit: "5" })).toEqual({});
  });

  test("Otari and OpenRouter sign-ins carry them", async () => {
    await startRedirect(otari(), { limit: "20", expiration: "1-year" });
    let url = new URL(globalThis.__assigned);
    expect(url.searchParams.get("limit")).toBe("20");
    expect(url.searchParams.get("expiration")).toBe("1-year");
    await startRedirect(openrouter());
    url = new URL(globalThis.__assigned);
    expect(url.searchParams.has("limit")).toBe(false);
    await startRedirect(openrouter({ limit: "3", expiration: "30-days" }));
    url = new URL(globalThis.__assigned);
    expect(url.searchParams.get("limit")).toBe("3");
    expect(url.searchParams.get("expiration")).toBe("30-days");
  });
});

describe("errors and spec checks", () => {
  test("every error code has a sentence", () => {
    for (const code of ["denied", "cancelled", "popup_blocked", "state_mismatch", "wrong_issuer", "expired", "exchange_failed", "storage_blocked", "insecure", "framed", "no_popup", "save_failed", "saved_key_invalid", "something_new"]) {
      const m = messageFor(code, { name: "Otari", site: "otari.ai", reason: "bad code" });
      expect(m.length > 10).toBe(true);
      expect(m.includes("{")).toBe(false);
    }
  });
  test("spec checks flag a key in the address and a mismatched router", () => {
    const store = createStore();
    store.upsert({ name: "Mixed", provider: "otari", key: "otk_v1_abcdef12345", router: "https://evil.example/v1" });
    setPage("https://news.example.org/?key=otk_v1_abcdef12345");
    const checks = Object.fromEntries(specChecks({ store, providers: [otari()] }).map((c) => [c.id, c.result]));
    expect(checks["key-not-in-url"]).toBe("fail");
    expect(checks["key-matches-router"]).toBe("warn");
    setPage("https://news.example.org/");
    store.clear();
    const ok = Object.fromEntries(specChecks({ store, providers: [otari()] }).map((c) => [c.id, c.result]));
    expect(ok["key-not-in-url"]).toBe("pass");
  });
});

test("the headless entry has everything the guide's no-component example uses", async () => {
  const h = await import("../src/headless.js");
  for (const name of ["startSignIn", "finishSignIn", "messageFor", "otari", "openrouter", "createStore", "specChecks", "testConnection", "STRINGS", "fill"]) {
    expect(typeof h[name]).not.toBe("undefined");
  }
});
