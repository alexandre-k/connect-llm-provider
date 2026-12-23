// The <connect-llm-provider> element in happy-dom.
import { beforeEach, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";

const win = new Window({ url: "https://news.example.org/story/1" });
for (const k of ["window", "document", "HTMLElement", "customElements", "CustomEvent", "Event", "CSSStyleSheet", "Node", "location", "history", "localStorage", "sessionStorage"]) {
  globalThis[k] = k === "window" ? win : win[k];
}
globalThis.isSecureContext = true;
globalThis.self = globalThis.top = globalThis;

const { defineConnectLlmProvider, otari, openrouter, packetwraithPay, pollinations, nanogpt, pkceProvider, createStore, openai, anthropic, keyProvider, ownServer, markModelBusy, clearModelBusy } = await import("../src/index.js");
defineConnectLlmProvider();

function mount(attrs = {}) {
  const el = document.createElement("connect-llm-provider");
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.providers = [otari(), openrouter(), packetwraithPay({ app: "news" })];
  document.body.append(el);
  return el;
}
const $ = (el, s) => el.shadowRoot.querySelector(s);
const $$ = (el, s) => [...el.shadowRoot.querySelectorAll(s)];
const byId = (el, s) => el.shadowRoot.getElementById(`${el._id}-${s}`);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function connectOtari() {
  const store = createStore();
  const profile = store.upsert({ provider: "otari", key: "otk_v1_abcdef123456", router: "https://api.otari.ai/api/v1", model: "alibaba/qwen3.8-flash", name: "Otari" });
  store.applyToTab(profile);
  return profile;
}

beforeEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  sessionStorage.clear();
  globalThis.isSecureContext = true;
  // A browser always has window.open; happy-dom's globals don't bring it here.
  globalThis.open = () => ({ location: { href: "" }, close() {} });
  globalThis.fetch = async () => new Response(JSON.stringify({ data: [{ id: "alibaba/qwen3.8-flash" }, { id: "meta/llama-4" }] }), { status: 200 });
});

describe("<connect-llm-provider>", () => {
  test("provider tiles: name, tagline, Connect each, Otari region switch", async () => {
    const el = mount();
    expect($(el, "h2").textContent).toBe("Choose your AI");
    expect($(el, ".status").textContent).toContain("Not connected yet");
    const tiles = $$(el, ".tile");
    expect(tiles.map((t) => t.querySelector(".n").textContent)).toEqual(["Otari", "OpenRouter", "Packetwraith Pay"]);
    expect(tiles[0].querySelector(".by").textContent).toBe("by Mozilla.ai");
    // Each provider's own website icon, with its initials when the icon can't load.
    expect(tiles[1].querySelector(".mark img").getAttribute("src")).toBe("https://openrouter.ai/favicon.ico");
    expect(tiles[1].querySelector(".mark img").getAttribute("referrerpolicy")).toBe("no-referrer");
    tiles[1].querySelector(".mark img").dispatchEvent(new Event("error"));
    expect($$(el, ".tile")[1].querySelector(".mark").textContent).toBe("OR");
    expect(byId(el, "go-otari").textContent).toBe("Connect");
    expect(byId(el, "go-otari").getAttribute("aria-label")).toBe("Connect to Otari");
    expect(tiles[2].querySelector(".fact").textContent).toContain("Opens in a small window.");
    expect($$(el, ".regions button").map((b) => b.textContent)).toEqual(["US account", "EU account"]);
    byId(el, "r-otari-eu").click();
    expect(byId(el, "r-otari-eu").getAttribute("aria-pressed")).toBe("true");
    const src = await Bun.file(new URL("../src/element.js", import.meta.url)).text();
    expect(src.includes(".innerHTML")).toBe(false);
  });

  test("no-icons shows initials; providers whose brand rules ask for permission have no icon", () => {
    const el = mount({ "no-icons": "" });
    expect($$(el, ".tile")[0].querySelector(".mark").textContent).toBe("O");
    expect($(el, ".mark img")).toBe(null);
    const el2 = mount();
    el2.providers = [openai(), keyProvider({ id: "x", name: "Acme AI", router: "https://api.acme.ai/v1", model: "m", keyUrl: "https://acme.ai/keys", icon: "https://acme.ai/i.png" })];
    expect($$(el2, ".tile")[0].querySelector(".mark").textContent).toBe("OA");
    expect($$(el2, ".tile")[1].querySelector(".mark img").getAttribute("src")).toBe("https://acme.ai/i.png");
  });

  test("no own-model or built-in choices: OAuth sign-in only", () => {
    const el = mount();
    expect(el.shadowRoot.textContent.includes("Use my own model")).toBe(false);
    expect(el.shadowRoot.textContent.includes("Built-in")).toBe(false);
    expect($(el, 'slot[name="before-account"]')).toBeTruthy();
    expect($(el, 'slot[name="after-account"]')).toBeTruthy();
  });

  test("on an insecure page the redirect tiles are off with a reason; the popup wallet stays on", () => {
    globalThis.isSecureContext = false;
    const el = mount();
    expect(byId(el, "go-otari").disabled).toBe(true);
    expect(byId(el, "go-packetwraith-pay").disabled).toBe(false);
    expect($(el, '[data-provider="otari"] .why').textContent).toContain("https");
  });

  test("Connect shows Connecting… on that tile; cancel goes back", async () => {
    globalThis.open = () => ({ location: { href: "" }, close() {} });
    const el = mount();
    byId(el, "go-otari").click();
    expect($(el, ".status").textContent).toContain("Connecting to Otari…");
    expect(byId(el, "go-otari").textContent).toContain("Connecting…");
    expect(byId(el, "go-openrouter").disabled).toBe(true);
    expect($(el, ".wait p").textContent).toContain("otari.ai tab");
    byId(el, "cancel").click();
    await tick();
    expect(byId(el, "go-otari").textContent).toBe("Connect");
    expect(byId(el, "go-openrouter").disabled).toBe(false);
  });

  test("a cancelled sign-in shows a calm notice with Try again", () => {
    const el = mount();
    el.showResult({ status: "cancelled", providerId: "otari", code: "cancelled" });
    expect($(el, ".notice").dataset.tone).toBe("info");
    expect($(el, ".notice").textContent).toContain("The Otari sign-in was cancelled. Nothing changed.");
    expect(byId(el, "retry").textContent).toBe("Try again");
  });

  test("a denied sign-in shows an alert with the reason", () => {
    const el = mount();
    el.showResult({ status: "cancelled", providerId: "otari", code: "denied" });
    expect($(el, '[role="alert"] b').textContent).toBe("Access wasn't approved on Otari");
    expect($(el, '[role="alert"]').textContent).toContain("You denied access or closed otari.ai");
    globalThis.open = () => ({ location: { href: "" }, close() {} });
    byId(el, "retry").click();
    expect($(el, ".notice")).toBe(null);
    expect(byId(el, "go-otari").textContent).toContain("Connecting…");
  });

  test("connected: notice, status, tile details, model list from the test, change model, disconnect", async () => {
    const profile = connectOtari();
    const el = mount();
    let applied = null;
    el.addEventListener("llm-apply", (e) => { applied = e.detail; });
    el.showResult({ status: "connected", providerId: "otari", profile });
    expect(applied.setup.router).toBe("https://api.otari.ai/api/v1");
    expect(JSON.stringify(applied)).not.toContain("otk_v1_abcdef123456");
    expect($(el, ".notice").textContent).toContain("Connected to Otari. Your key is saved in this browser.");
    await tick(10);
    const status = $(el, ".status").textContent;
    expect(status).toContain("In use: Otari");
    expect(status).toContain("key …3456");
    expect(status).toContain("goes to api.otari.ai");
    expect($(el, '.status a[href="https://otari.ai/dashboard#/keys"]').textContent).toContain("Manage this key on Otari");
    expect($(el, ".tile.on .badge").textContent).toBe("Connected");
    expect(byId(el, "go-otari").textContent).toBe("Replace key");
    expect(byId(el, "result").textContent).toContain("Connection is working");
    const options = [...byId(el, "model").options].map((o) => o.value);
    expect(options).toEqual(["alibaba/qwen3.8-flash", "meta/llama-4"]);
    byId(el, "model").value = "meta/llama-4";
    byId(el, "model").dispatchEvent(new Event("change"));
    expect(createStore().active().model).toBe("meta/llama-4");
    byId(el, "disconnect").click();
    // Disconnect keeps the key saved, so Connect can use it again.
    expect(createStore().load().profiles.length).toBe(1);
    expect(createStore().active()).toBe(null);
    expect($(el, ".tile.on")).toBe(null);
    expect(byId(el, "go-otari").textContent).toBe("Use saved key");
    expect($(el, '[data-provider="otari"] .note').textContent).toContain("A Otari key (…3456) is saved in this browser");
  });

  test("Connect with a saved key reuses it: no window, no new key", async () => {
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_v1_saved123456", router: "https://api.otari.ai/api/v1", model: "alibaba/qwen3.8-flash", name: "Otari" }, { select: false });
    let opened = 0;
    globalThis.open = () => { opened++; return { location: { href: "" }, close() {} }; };
    const el = mount();
    byId(el, "go-otari").click();
    await tick(20);
    expect(opened).toBe(0);
    expect($(el, ".notice").textContent).toContain("with the key already saved in this browser. No new key was made.");
    expect(createStore().active().key).toBe("otk_v1_saved123456");
    expect(createStore().load().profiles.length).toBe(1);
  });

  test("a saved key the provider refuses is removed and says so; Replace key opens the sign-in", async () => {
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_v1_dead123456", router: "https://api.otari.ai/api/v1", model: "m", name: "Otari" }, { select: false });
    globalThis.fetch = async () => new Response("", { status: 401 });
    const win = { location: { href: "" }, close() {} };
    globalThis.open = () => win;
    const el = mount();
    byId(el, "go-otari").click();
    await tick(20);
    expect($(el, ".notice").textContent).toContain("no longer works");
    expect(createStore().load().profiles.length).toBe(0);
    byId(el, "retry").click();
    await tick(20);
    expect(new URL(win.location.href).origin).toBe("https://api.otari.ai");
  });

  test("the visitor picks the new key's spending limit and expiry", async () => {
    const win = { location: { href: "" }, close() {} };
    globalThis.open = () => win;
    const el = mount();
    const limit = byId(el, "limit-otari");
    expect(limit.value).toBe("5");
    expect(byId(el, "expiry-otari").value).toBe("30-days");
    limit.value = "12.5";
    limit.dispatchEvent(new Event("input"));
    byId(el, "expiry-otari").value = "7-days";
    byId(el, "expiry-otari").dispatchEvent(new Event("change"));
    expect(byId(el, "limit-otari").value).toBe("12.5");
    // OpenRouter suggests nothing unless picked.
    expect(byId(el, "limit-openrouter").value).toBe("");
    // The wallet sets its own limits.
    expect($$(el, ".tile")[2].textContent).toContain("sets what the key may spend in its own window");
    byId(el, "go-otari").click();
    await tick(20);
    const url = new URL(win.location.href);
    expect(url.searchParams.get("limit")).toBe("12.5");
    expect(url.searchParams.get("expiration")).toBe("7-days");
  });

  test("a refused key says so", async () => {
    connectOtari();
    globalThis.fetch = async () => new Response("", { status: 401 });
    const el = mount();
    await el._runTest();
    expect(byId(el, "result").textContent).toContain("Otari refused the key (error 401)");
  });

  test("saved list: details, use, remove, forget all with an in-panel confirm", () => {
    const store = createStore();
    store.upsert({ provider: "openrouter", name: "OpenRouter", key: "sk-or-v1-1234567890", router: "https://openrouter.ai/api/v1", model: "x" }, { select: false });
    connectOtari();
    const el = mount();
    expect($$(el, ".item").length).toBe(2);
    expect($(el, ".item.on .n").textContent).toContain("Otari");
    expect($(el, ".item.on .s").textContent).toBe("alibaba/qwen3.8-flash · otari.ai · key …3456");
    $$(el, ".item:not(.on) button")[0].click();
    expect(createStore().active().router).toBe("https://openrouter.ai/api/v1");
    expect(byId(el, "clear").textContent).toBe("Forget all saved setups");
    byId(el, "clear").click();
    expect(createStore().load().profiles.length).toBe(2);
    byId(el, "clear-yes").click();
    expect(createStore().load().profiles.length).toBe(0);
    expect($(el, ".empty").textContent).toBe("No saved setups yet.");
  });

  test("hide-header, hide-saved and hide-footer", () => {
    const el = mount({ "hide-header": "", "hide-saved": "", "hide-footer": "" });
    expect($(el, "h2")).toBe(null);
    expect($(el, ".saved")).toBe(null);
    expect($(el, ".foot")).toBe(null);
    expect($(el, ".tiles")).toBeTruthy();
  });

  test("optional providers show only when the site adds them; Pollinations' limit is in pollen", () => {
    const el = mount();
    expect($$(el, ".tile").map((t) => t.querySelector(".n").textContent)).not.toContain("Pollinations");
    el.providers = [otari(), openrouter(), nanogpt(), pollinations()];
    expect($$(el, ".tile").map((t) => t.querySelector(".n").textContent)).toEqual(["Otari", "OpenRouter", "NanoGPT", "Pollinations"]);
    const labels = $$(el, ".limits label.field").map((l) => l.textContent);
    expect(labels.some((t) => t.startsWith("Spending limit (pollen)"))).toBe(true);
    expect(byId(el, "limit-pollinations").getAttribute("max")).toBe("10");
    expect(byId(el, "limit-nanogpt")).toBe(null);
  });

  test("a provider that takes a reset period shows it next to the limit; a connected key shows its period", async () => {
    const acme = pkceProvider({ id: "acme", name: "Acme", router: "https://api.acme.example/v1", model: "m", keyOptions: { limit: { default: "5" }, limitReset: { default: "monthly" } }, authorize: () => "https://acme.example/auth", exchange: async () => "k" });
    const el = mount();
    el.providers = [openrouter(), acme];
    expect(byId(el, "reset-acme").value).toBe("monthly");
    expect([...byId(el, "reset-acme").options].map((o) => o.textContent)).toEqual(["Never", "daily", "weekly", "monthly"]);
    expect(byId(el, "reset-openrouter")).toBe(null);
    const store = createStore();
    const p = store.upsert({ provider: "openrouter", key: "sk-or-v1-abcdef123456", router: "https://openrouter.ai/api/v1", model: "x", name: "OpenRouter" });
    store.applyToTab(p);
    globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).endsWith("/key") ? { data: { limit: 10, limit_reset: "monthly" } } : { data: [{ id: "x" }] }), { status: 200 });
    el.showResult({ status: "connected", providerId: "openrouter", profile: p });
    await tick(20);
    expect($(el, ".lim").textContent).toContain("$10.00 (resets monthly)");
  });

  test("strings can be translated", () => {
    const el = mount();
    el.strings = { title: "Choisissez votre IA", connect: "Connecter", "otari.by": "par Mozilla.ai", "region.eu": "Compte UE" };
    expect($(el, "h2").textContent).toBe("Choisissez votre IA");
    expect($(el, '[data-provider="otari"] .by').textContent).toBe("par Mozilla.ai");
    expect(byId(el, "r-otari-eu").textContent).toBe("Compte UE");
    expect(byId(el, "go-otari").textContent).toBe("Connecter");
  });

  test("a paste-a-key provider: field, check, save, connected; a relay-only one is off with a reason", async () => {
    const el = mount();
    el.providers = [openai(), keyProvider({ id: "groq", name: "Groq", router: "https://api.groq.com/openai/v1", model: "m", keyUrl: "https://console.groq.com/keys", browser: false })];
    expect($(el, ".sub").textContent).toContain("paste");
    expect(byId(el, "go-groq").disabled).toBe(true);
    expect($(el, '[data-provider="groq"] .why').textContent).toContain("doesn't accept requests from web pages");
    expect(byId(el, "key-groq")).toBe(null);
    const input = byId(el, "key-openai");
    expect(input.type).toBe("password");
    expect(byId(el, "go-openai").textContent).toBe("Check and save key");
    globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).endsWith("/models") && input.value === "sk-good" ? { data: [{ id: "gpt-5-mini" }] } : {}), { status: input.value === "sk-good" ? 200 : 401 });
    input.value = "sk-wrong";
    input.dispatchEvent(new Event("input"));
    byId(el, "go-openai").click();
    await tick(20);
    expect($(el, ".notice").textContent).toContain("OpenAI refused this key (error 401)");
    expect(createStore().load().profiles).toEqual([]);
    const again = byId(el, "key-openai");
    again.value = "sk-good";
    again.dispatchEvent(new Event("input"));
    input.value = "sk-good";
    byId(el, "go-openai").click();
    await tick(20);
    expect($(el, ".notice").textContent).toContain("Connected to OpenAI");
    expect($(el, ".tile.on").dataset.provider).toBe("openai");
    expect(createStore().active().key).toBe("sk-good");
  });

  test("parts, slots and theme hooks for styling from the page", () => {
    const el = mount({ theme: "dark" });
    for (const part of ["panel", "header", "status", "provider-tile", "connect-button", "limit-fields", "saved-list", "footer"]) {
      expect($(el, `[part~="${part}"]`)).toBeTruthy();
    }
    expect($$(el, "slot").map((s) => s.name)).toEqual(["before-providers", "before-account", "after-account", "after-providers"]);
  });

  test("picture models leave the list, a 502 moves on, and a saved picture model moves to the default", async () => {
    const store = createStore();
    const p = store.upsert({ provider: "otari", key: "otk_v1_abcdef123456", router: "https://api.otari.ai/api/v1", model: "google/gemini-nano-banana-2.1", name: "Otari" });
    store.applyToTab(p);
    const asked = [];
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith("/models")) return new Response(JSON.stringify({ data: [
        { id: "alibaba/qwen3.8-flash" }, { id: "google/gemini-nano-banana-2.1" }, { id: "openai/gpt-image-2" },
        { id: "x/picture", architecture: { output_modalities: ["image"] } }, { id: "meta/llama-4" }] }), { status: 200 });
      if (!init?.body) return new Response("{}", { status: 200 });
      const model = JSON.parse(init.body).model;
      asked.push(model);
      return model === "alibaba/qwen3.8-flash" ? new Response("{}", { status: 502 }) : new Response(JSON.stringify({ choices: [] }), { status: 200 });
    };
    const el = mount();
    await tick(20);
    // The picture model went back to the default, which answered 502, so the panel moved on.
    expect(asked).toEqual(["alibaba/qwen3.8-flash", "meta/llama-4"]);
    expect(createStore().active().model).toBe("meta/llama-4");
    expect([...byId(el, "model").options].map((o) => o.value)).toEqual(["meta/llama-4"]);
    clearModelBusy("https://api.otari.ai/api/v1", "alibaba/qwen3.8-flash");
  });

  test("only models that answered are listed; no credit says so; paused models are left out; Find more models", async () => {
    connectOtari();
    const ids = Array.from({ length: 14 }, (_, i) => `m/${String(i).padStart(2, "0")}`);
    let credit = false;
    const asked = [];
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "alibaba/qwen3.8-flash" }, { id: "p/paused", available: false }, ...ids.map((id) => ({ id }))] }), { status: 200 });
      if (!init?.body) return new Response("{}", { status: 200 });
      asked.push(JSON.parse(init.body).model);
      return credit ? new Response(JSON.stringify({ choices: [] }), { status: 200 }) : new Response("{}", { status: 402 });
    };
    const el = mount();
    await tick(30);
    expect(asked.length).toBe(10);
    expect(asked.includes("p/paused")).toBe(false);
    expect(byId(el, "result").textContent).toContain("no credit");
    expect([...byId(el, "model").options].map((o) => o.value)).toEqual(["alibaba/qwen3.8-flash"]);
    // With credit, five that answer are found and listed; more on request.
    localStorage.removeItem("connect-llm-provider:busy-models");
    credit = true;
    asked.length = 0;
    byId(el, "test").click();
    await tick(30);
    expect(asked.length).toBe(5);
    expect([...byId(el, "model").options].length).toBe(5);
    byId(el, "more-models").click();
    await tick(30);
    expect([...byId(el, "model").options].length).toBe(10);
  });

  test("a key saved with OpenRouter's old default model moves to openrouter/free", async () => {
    const store = createStore();
    const p = store.upsert({ provider: "openrouter", key: "sk-or-v1-abcdef123456", router: "https://openrouter.ai/api/v1", model: "google/gemma-4-31b-it:free", name: "OpenRouter" });
    store.applyToTab(p);
    globalThis.fetch = async () => new Response(JSON.stringify({ data: [{ id: "openrouter/free" }, { id: "google/gemma-4-31b-it:free" }] }), { status: 200 });
    const el = mount();
    await tick(10);
    expect(createStore().active().model).toBe("openrouter/free");
  });

  test("Test connection tries the model, and a rate-limited one is swapped for one that answers", async () => {
    connectOtari();
    const asked = [];
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "alibaba/qwen3.8-flash" }, { id: "meta/llama-4:free" }, { id: "x/other" }] }), { status: 200 });
      const model = JSON.parse(init.body).model;
      asked.push(model);
      return model === "alibaba/qwen3.8-flash"
        ? new Response("{}", { status: 429, headers: { "retry-after": "120" } })
        : new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 });
    };
    const el = mount();
    await tick(20);
    expect(asked).toEqual(["alibaba/qwen3.8-flash", "meta/llama-4:free", "x/other"]);
    expect(createStore().active().model).toBe("meta/llama-4:free");
    expect(byId(el, "result").textContent).toContain("now uses meta/llama-4:free");
    const options = () => [...byId(el, "model").options].map((o) => o.textContent);
    expect(options()).toEqual(["meta/llama-4:free", "x/other"]);
    // Test connection checks the model in use again; nothing else.
    byId(el, "test").click();
    await tick(20);
    expect(asked.slice(3)).toEqual(["meta/llama-4:free"]);
    expect(byId(el, "result").textContent).toContain("meta/llama-4:free answered");
    clearModelBusy("https://api.otari.ai/api/v1", "alibaba/qwen3.8-flash");
  });

  test("Packetwraith Pay: the model list answers but a test message times out: no 'can't reach', the next model is tried", async () => {
    const store = createStore();
    const p = store.upsert({ provider: "packetwraith-pay", key: "bk_abcdef123456", router: "https://llm.packetwraith.site/v1", model: "openrouter/free", name: "Packetwraith Pay" });
    store.applyToTab(p);
    const asked = [];
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "openrouter/free" }, { id: "tools" }] }), { status: 200 });
      const model = JSON.parse(init.body).model;
      asked.push(model);
      if (model === "openrouter/free") throw Object.assign(new Error("signal timed out"), { name: "TimeoutError" });
      return new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 });
    };
    const el = mount();
    await tick(20);
    expect(asked).toEqual(["openrouter/free", "tools"]);
    expect(byId(el, "result").textContent).not.toContain("Can't reach");
    expect(createStore().active().model).toBe("tools");
    clearModelBusy("https://llm.packetwraith.site/v1", "openrouter/free");
  });

  test("when no model answers a test message in time, the panel says so instead of 'can't reach'", async () => {
    const store = createStore();
    const p = store.upsert({ provider: "packetwraith-pay", key: "bk_abcdef123456", router: "https://llm.packetwraith.site/v1", model: "openrouter/free", name: "Packetwraith Pay" });
    store.applyToTab(p);
    globalThis.fetch = async (url) => {
      if (String(url).endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "openrouter/free" }, { id: "tools" }] }), { status: 200 });
      throw Object.assign(new Error("signal timed out"), { name: "TimeoutError" });
    };
    const el = mount();
    await tick(20);
    const text = byId(el, "result").textContent;
    expect(text).not.toContain("Can't reach");
    expect(text).toContain("llm.packetwraith.site is connected, but no model answered");
    clearModelBusy("https://llm.packetwraith.site/v1", "openrouter/free");
    clearModelBusy("https://llm.packetwraith.site/v1", "tools");
  });

  test("a busy model leaves the model list, the one in use says so, and both come back", async () => {
    const profile = connectOtari();
    globalThis.fetch = async () => new Response(JSON.stringify({ data: [{ id: "alibaba/qwen3.8-flash" }, { id: "meta/llama-4-scout" }, { id: "busy/one" }] }), { status: 200 });
    const el = mount();
    el.showResult({ status: "connected", providerId: "otari", profile });
    await tick(20);
    const options = () => [...byId(el, "model").options].map((o) => o.textContent);
    expect(options()).toEqual(["alibaba/qwen3.8-flash", "busy/one", "meta/llama-4-scout"]);
    markModelBusy("https://api.otari.ai/api/v1", "busy/one", { retryAfterMs: 60000 });
    expect(options()).toEqual(["alibaba/qwen3.8-flash", "meta/llama-4-scout"]);
    markModelBusy("https://api.otari.ai/api/v1", "alibaba/qwen3.8-flash", { retryAfterMs: 120000 });
    expect(options()[0]).toBe("alibaba/qwen3.8-flash (busy)");
    expect($(el, ".more .why").textContent).toContain("is busy right now");
    expect($(el, ".more .why").textContent).toContain("about 2 min");
    clearModelBusy("https://api.otari.ai/api/v1", "busy/one");
    clearModelBusy("https://api.otari.ai/api/v1", "alibaba/qwen3.8-flash");
    expect(options()).toEqual(["alibaba/qwen3.8-flash", "busy/one", "meta/llama-4-scout"]);
    expect($(el, ".more .why")).toBe(null);
  });

  test("an expired saved key shows Connect, not Use saved key", () => {
    const store = createStore();
    store.upsert({ provider: "openrouter", key: "sk-or-v1-abcdef123456", router: "https://openrouter.ai/api/v1", model: "x", name: "OpenRouter", expiresAt: "2020-01-01T00:00:00Z" }, { select: false });
    const el = mount();
    expect(byId(el, "go-openrouter").textContent).toBe("Connect");
    expect($(el, '[data-provider="openrouter"] .note').textContent).toContain("has expired");
  });

  test("Remove deletes the key at the provider where it can, and links to the account where it can't", async () => {
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_v1_abcdef123456", router: "https://api.otari.ai/api/v1", model: "m", name: "Otari" }, { select: false });
    store.upsert({ provider: "openrouter", key: "sk-or-v1-abcdef123456", router: "https://openrouter.ai/api/v1", model: "m", name: "OpenRouter" }, { select: false });
    const calls = [];
    globalThis.fetch = async (url, init) => { calls.push(String(url)); return new Response("", { status: 200 }); };
    const el = mount();
    const removeOf = (name) => $$(el, ".item").find((li) => li.querySelector(".n").textContent === name).querySelector("button.danger-outline");
    removeOf("Otari").click();
    await tick(10);
    expect(calls).toContain("https://api.otari.ai/api/v1/oauth/apps/revoke");
    expect($(el, ".notice").textContent).toContain("Removed the Otari key from this browser and deleted it at Otari.");
    removeOf("OpenRouter").click();
    await tick(10);
    expect($(el, ".notice").textContent).toContain("OpenRouter doesn't let a site delete its keys");
    expect($(el, '.notice a[href="https://openrouter.ai/settings/keys"]').textContent).toContain("Delete it on openrouter.ai");
    expect(createStore().load().profiles).toEqual([]);
  });

  test("Forget all deletes the keys at the providers that allow it", async () => {
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_v1_abcdef123456", router: "https://api.otari.ai/api/v1", model: "m", name: "Otari" }, { select: false });
    store.upsert({ provider: "nanogpt", key: "sk-nano-abcdef123456", router: "https://api.nano-gpt.com/api/v1", model: "m", name: "NanoGPT" }, { select: false });
    const calls = [];
    globalThis.fetch = async (url) => { calls.push(String(url)); return new Response("", { status: 200 }); };
    const el = mount();
    el.providers = [otari(), nanogpt()];
    byId(el, "clear").click();
    byId(el, "clear-yes").click();
    await tick(10);
    expect(calls.sort()).toEqual(["https://api.otari.ai/api/v1/oauth/apps/revoke", "https://nano-gpt.com/oauth/revoke"]);
    expect($(el, ".notice").textContent).toContain("deleted them at their providers");
  });

  test("simple: a saved key is used behind a plain Connect, with no notes about it", () => {
    const store = createStore();
    store.upsert({ provider: "openrouter", key: "sk-or-v1-abcdef123456", router: "https://openrouter.ai/api/v1", model: "x", name: "OpenRouter" }, { select: false });
    const el = mount({ simple: "" });
    expect(byId(el, "go-openrouter").textContent).toBe("Connect");
    expect($(el, '[data-provider="openrouter"] .note')).toBe(null);
    expect(byId(el, "new-openrouter")).toBe(null);
    const p = store.load().profiles[0];
    store.select(p.id);
    store.applyToTab(p);
    el.showResult({ status: "connected", providerId: "openrouter", profile: p, reused: true });
    expect(byId(el, "go-openrouter")).toBe(null); // no Replace key
    expect($(el, ".more").textContent).not.toContain("Disconnect stops using");
    expect($(el, ".saved")).toBe(null); // no "Saved in this browser" list
  });

  test("layout=horizontal puts the cards in a row and lets the panel grow", async () => {
    const { CSS } = await import("../src/index.js");
    expect(CSS).toContain(':host([layout="horizontal"]) { max-width: none; }');
    expect(CSS).toContain(':host([layout="horizontal"]) .tiles { display: grid;');
  });

  test("simple: no encryption at all; a locked key is ignored and Connect signs in again", async () => {
    const store = createStore();
    store.upsert({ provider: "otari", key: "otk_v1_abcdef123456", router: "https://api.otari.ai/api/v1", model: "alibaba/qwen3.8-flash", name: "Otari" }, { select: false });
    await store.enableEncryption("correct horse", { iterations: 1000 });
    store.lock();
    const el = mount({ simple: "", encryption: "" });
    expect(el.shadowRoot.textContent).not.toContain("locked");
    expect(el.shadowRoot.textContent).not.toContain("Encrypt saved keys");
    expect(byId(el, "go-otari").textContent).toBe("Connect");
  });

  test("simple: no Test button, no 'working' line, no expiry or provider note; the model is checked once per tab", async () => {
    const store = createStore();
    const p = store.upsert({ provider: "openrouter", key: "sk-or-v1-abcdef123456", router: "https://openrouter.ai/api/v1", model: "a/busy:free", name: "OpenRouter", limit: "$1.00", expiresAt: new Date(Date.now() + 86400000).toISOString() });
    store.applyToTab(p);
    const asked = [];
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "a/busy:free" }, { id: "openrouter/free" }] }), { status: 200 });
      if (!init?.body) return new Response(JSON.stringify({ data: {} }), { status: 200 });
      const model = JSON.parse(init.body).model;
      asked.push(model);
      return model === "a/busy:free" ? new Response("{}", { status: 429 }) : new Response(JSON.stringify({ choices: [] }), { status: 200 });
    };
    const el = mount({ simple: "" });
    await tick(20);
    expect(byId(el, "test")).toBe(null);
    expect($(el, ".lim").textContent).toContain("$1.00");
    expect($(el, ".lim").textContent).not.toContain("expires");
    expect(el.shadowRoot.textContent).not.toContain("Starts on free models");
    expect(asked).toEqual(["a/busy:free", "openrouter/free"]);
    expect(createStore().active().model).toBe("openrouter/free");
    expect(byId(el, "result").hidden).toBe(false);
    expect(byId(el, "result").textContent).toContain("now uses openrouter/free");
    // Without a switch, a working model shows no line.
    el._test = { state: "ok", text: "Connection is working." };
    el._paintTest();
    expect(byId(el, "result").hidden).toBe(true);
    // A second panel in the same tab doesn't ask again.
    document.body.replaceChildren();
    mount({ simple: "" });
    await tick(20);
    expect(asked.length).toBe(2);
    clearModelBusy("https://openrouter.ai/api/v1", "a/busy:free");
  });

  test("encryption: turn it on, lock, unlock with the passphrase, wrong passphrase refused", async () => {
    const store = createStore();
    const p = store.upsert({ provider: "openrouter", key: "sk-or-v1-abcdef123456", router: "https://openrouter.ai/api/v1", model: "x", name: "OpenRouter" });
    store.applyToTab(p);
    globalThis.fetch = async () => new Response(JSON.stringify({ data: [{ id: "x" }] }), { status: 200 });
    const el = mount({ encryption: "" });
    el._vaultOptions = { iterations: 1000 };
    const v = (x) => byId(el, `vault-${x}`);
    v("start").click();
    v("new").value = "short";
    v("again").value = "short";
    v("on-go").click();
    await tick(50);
    expect($(el, ".saved .why").textContent).toContain("at least 8");
    v("new").value = "correct horse";
    v("again").value = "correct horse";
    v("on-go").click();
    await tick(200);
    expect(localStorage.getItem(store.names.storeKey)).not.toContain("abcdef123456");
    expect($(el, '[part~="vault"]').textContent).toContain("unlocked on this visit");
    v("lock").click();
    expect($(el, ".tile.on")).toBe(null);
    expect($(el, '[data-provider="openrouter"] .note').textContent).toContain("saved but locked");
    v("unlock").value = "wrong one";
    v("unlock-go").click();
    await tick(200);
    expect($(el, ".saved .why").textContent).toContain("doesn't open");
    v("unlock").value = "correct horse";
    v("unlock-go").click();
    await tick(200);
    expect(createStore().active().key).toBe("sk-or-v1-abcdef123456");
    expect($(el, ".tile.on").dataset.provider).toBe("openrouter");
  });

  test("encryption stays off and out of sight unless the site offers it", () => {
    const el = mount();
    expect(byId(el, "vault-start")).toBe(null);
  });
});

describe("Use my own model", () => {
  beforeEach(() => { document.body.innerHTML = ""; localStorage.clear(); sessionStorage.clear(); });

  test("paste-a-key providers and the own server sit behind Show, under the sign-ins", () => {
    const el = document.createElement("connect-llm-provider");
    el.providers = [otari(), openrouter(), anthropic(), openai(), ownServer()];
    document.body.append(el);
    const tiles = () => $$(el, "[data-provider]").map((t) => t.dataset.provider);
    expect(tiles()).toEqual(["otari", "openrouter"]);
    expect($(el, ".own h3").textContent).toBe("Use my own model");
    expect($(el, ".own .note").textContent).toBe("Paste an API key from Anthropic, OpenAI, or use your own server, a local model or any OpenAI-compatible service.");
    expect(byId(el, "own-toggle").getAttribute("aria-expanded")).toBe("false");
    byId(el, "own-toggle").click();
    expect(tiles()).toEqual(["otari", "openrouter", "anthropic", "openai", "own-server"]);
    expect(byId(el, "own-toggle").textContent).toBe("Hide");
    expect(byId(el, "ep-address").getAttribute("placeholder")).toBe("http://localhost:11434/v1");
    byId(el, "own-toggle").click();
    expect(tiles()).toEqual(["otari", "openrouter"]);
  });

  test("with no sign-in to offer, the paste-a-key providers make the list", () => {
    const el = document.createElement("connect-llm-provider");
    el.providers = [anthropic(), openai()];
    document.body.append(el);
    expect($(el, ".own")).toBeNull();
    expect($$(el, "[data-provider]").length).toBe(2);
  });

  test("it opens by itself while one of its setups is in use", () => {
    const store = createStore();
    store.applyToTab(store.upsert({ provider: "own-server", key: "", router: "http://localhost:11434/v1", model: "llama3.2", name: "Your own server" }));
    const el = document.createElement("connect-llm-provider");
    el.providers = [otari(), ownServer()];
    document.body.append(el);
    expect(byId(el, "own-toggle").getAttribute("aria-expanded")).toBe("true");
    expect($(el, '[data-provider="own-server"]').classList.contains("on")).toBe(true);
  });

  test("Connect on the own server checks it and saves it", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ data: [{ id: "llama3.2" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    try {
      const el = document.createElement("connect-llm-provider");
      el.setAttribute("own-open", "");
      el.providers = [otari(), ownServer()];
      document.body.append(el);
      const seen = [];
      el.addEventListener("llm-signin", (e) => seen.push(e.detail));
      const addr = byId(el, "ep-address");
      addr.value = "http://localhost:11434/v1";
      addr.dispatchEvent(new Event("input"));
      $(el, '[data-provider="own-server"] button.go').click();
      await tick(20);
      expect(seen[0]).toMatchObject({ status: "connected", providerId: "own-server" });
      expect(createStore().active()).toEqual({ key: "", router: "http://localhost:11434/v1", model: "llama3.2" });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("a server elsewhere with no key says why, and saves nothing", async () => {
    const el = document.createElement("connect-llm-provider");
    el.setAttribute("own-open", "");
    el.providers = [otari(), ownServer()];
    document.body.append(el);
    const addr = byId(el, "ep-address");
    addr.value = "https://llm.example.org/v1";
    addr.dispatchEvent(new Event("input"));
    $(el, '[data-provider="own-server"] button.go').click();
    await tick(10);
    expect($(el, ".notice").textContent).toContain("needs an API key");
    expect(createStore().load().profiles).toEqual([]);
  });
});
