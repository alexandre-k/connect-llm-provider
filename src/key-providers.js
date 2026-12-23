// key-providers.js - optional providers that have no sign-in for websites. None is on by
// default. The visitor makes an API key on the provider's own site and pastes it into the
// panel; the panel checks it against the provider's model list before it saves it in this
// browser. Every one of them speaks the OpenAI chat completions API.
//
// A pasted key is an account key: it has whatever limits the visitor set on it at the
// provider, and nothing more. Prefer the OAuth providers when they fit; they make a key just
// for this site, often with a spending limit and an expiry.
//
// Providers whose API refuses requests from web pages (Mistral, Groq, Together AI) aren't
// here: a key for them can't be used from the browser. A provider of your own made with
// keyProvider({ browser: false }) shows as unavailable unless you pass `relay`, your own
// server that forwards requests; a relay sees the key. docs/references.md has the sources.

/**
 * A provider whose key the visitor pastes.
 * @param {object} cfg
 * @param {string} cfg.id
 * @param {string} cfg.name
 * @param {string} cfg.router  OpenAI-compatible base URL (…/v1)
 * @param {string} cfg.model   default model
 * @param {string} cfg.keyUrl  where the visitor makes a key
 * @param {string} [cfg.site]
 * @param {string} [cfg.by]
 * @param {string} [cfg.fact]
 * @param {string} [cfg.keyPrefix]  what its keys start with, to catch a key pasted in the wrong tile
 * @param {string} [cfg.manageUrl]
 * @param {Record<string,string>} [cfg.headers]  extra request headers the provider needs from a browser
 * @param {boolean|null} [cfg.browser]  true: accepts requests from web pages; false: refuses them; null: not checked
 * @param {string} [cfg.relay]  the site's own relay, used in place of `router`
 */
export function keyProvider(cfg) {
  if (!cfg?.id || !cfg.name || !cfg.router || !cfg.keyUrl) throw new Error("keyProvider needs id, name, router and keyUrl");
  const router = (cfg.relay || cfg.router).replace(/\/+$/, "");
  return {
    kind: "key",
    site: new URL(cfg.keyUrl).host,
    manageUrl: cfg.keyUrl,
    browser: null,
    ...cfg,
    router,
    relayed: !!cfg.relay,
    headers: { ...(cfg.headers || {}) },
  };
}

const opt = (opts) => ({ ...(opts.model ? { model: opts.model } : {}), ...(opts.relay ? { relay: opts.relay } : {}), ...(opts.icon !== undefined ? { icon: opts.icon } : {}) });

/** OpenAI. Its chat completions API answers web pages. */
export function openai(opts = {}) {
  return keyProvider({
    id: "openai", name: "OpenAI", by: "platform.openai.com", fact: "Paste a key from your OpenAI account",
    router: "https://api.openai.com/v1", model: "gpt-5-mini", keyPrefix: "sk-",
    keyUrl: "https://platform.openai.com/api-keys", browser: true, ...opt(opts),
  });
}

/**
 * Anthropic (Claude), through its OpenAI SDK compatibility layer. Browsers must send the
 * anthropic-dangerous-direct-browser-access header, which Anthropic added for exactly this.
 */
export function anthropic(opts = {}) {
  return keyProvider({
    id: "anthropic", name: "Anthropic", by: "Claude models", fact: "Paste a key from the Claude Console",
    router: "https://api.anthropic.com/v1", model: "claude-haiku-4-5-20251001", keyPrefix: "sk-ant-",
    keyUrl: "https://platform.claude.com/keys/api-keys", browser: true,
    // Spec: Anthropic browser access (this header lets a web page call the API); Fetch CORS
    headers: { "anthropic-dangerous-direct-browser-access": "true" }, ...opt(opts),
  });
}

/** Google Gemini, through its OpenAI compatibility endpoint. Browser use is not documented. */
export function gemini(opts = {}) {
  return keyProvider({
    id: "gemini", name: "Google Gemini", by: "Google AI Studio", fact: "Paste a key from Google AI Studio",
    router: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.5-flash", keyPrefix: "AIza",
    keyUrl: "https://aistudio.google.com/apikey", browser: null, ...opt(opts),
  });
}

/** xAI (Grok). */
export function xai(opts = {}) {
  return keyProvider({
    id: "xai", name: "xAI", by: "Grok models", fact: "Paste a key from the xAI console",
    router: "https://api.x.ai/v1", model: "grok-3-mini", keyPrefix: "xai-",
    // xAI's brand rules allow its marks to refer to its services, unaltered.
    icon: "https://x.ai/favicon.ico",
    keyUrl: "https://console.x.ai", browser: true, ...opt(opts),
  });
}

/** DeepSeek. Browser use is not documented. Its keys start with sk- like OpenAI's. */
export function deepseek(opts = {}) {
  return keyProvider({
    id: "deepseek", name: "DeepSeek", by: "platform.deepseek.com", fact: "Paste a key from the DeepSeek platform",
    router: "https://api.deepseek.com/v1", model: "deepseek-chat",
    icon: "https://www.deepseek.com/favicon.ico",
    keyUrl: "https://platform.deepseek.com/api_keys", browser: null, ...opt(opts),
  });
}

/** Fireworks AI. Browser use is not documented. */
export function fireworks(opts = {}) {
  return keyProvider({
    id: "fireworks", name: "Fireworks AI", by: "Open models", fact: "Paste a key from your Fireworks account",
    router: "https://api.fireworks.ai/inference/v1", model: "accounts/fireworks/models/llama-v3p1-8b-instruct", keyPrefix: "fw_",
    icon: "https://fireworks.ai/favicon.ico",
    keyUrl: "https://fireworks.ai/account/api-keys", browser: null, ...opt(opts),
  });
}

/** Cerebras. Browser use is not documented. */
export function cerebras(opts = {}) {
  return keyProvider({
    id: "cerebras", name: "Cerebras", by: "Fast inference", fact: "Paste a key from Cerebras Cloud",
    router: "https://api.cerebras.ai/v1", model: "llama3.1-8b", keyPrefix: "csk-",
    icon: "https://www.cerebras.ai/favicon.ico",
    keyUrl: "https://cloud.cerebras.ai", browser: null, ...opt(opts),
  });
}

/**
 * The visitor's own server: Ollama or LM Studio on their computer, vLLM, LiteLLM, or any
 * other service that speaks the OpenAI chat completions API. The visitor types its address,
 * a key when it needs one, and a model (else the first one the server lists). A server on
 * this computer (localhost) may take no key; any other needs one. The server has to answer
 * requests from this page (CORS); for Ollama, set OLLAMA_ORIGINS.
 * @param {{id?: string, name?: string, placeholder?: string, model?: string, icon?: string|null}} [opts]
 */
export function ownServer(opts = {}) {
  return {
    kind: "endpoint",
    id: opts.id || "own-server",
    name: opts.name || "Your own server",
    by: "Any OpenAI-compatible service",
    fact: "Ollama, LM Studio, vLLM, LiteLLM or another server",
    placeholder: opts.placeholder || "http://localhost:11434/v1",
    model: opts.model || "",
    site: "",
    headers: {},
    browser: true,
    ...(opts.icon !== undefined ? { icon: opts.icon } : {}),
  };
}

/** All seven, in the order the demo shows them. */
export function keyProviders() {
  return [openai(), anthropic(), gemini(), xai(), deepseek(), fireworks(), cerebras()];
}

/**
 * The headers a request to a saved setup needs: the key as a bearer token, JSON, and any
 * header its provider asks for from a browser (Anthropic's, for one).
 * @param {{key?: string, router?: string}} setup  e.g. store.active()
 * @param {Array<{router?: string, headers?: Record<string,string>}>} [providers]
 */
// Spec: OpenAI chat completions API (Authorization: Bearer key)
export function headersFor(setup, providers = []) {
  const out = { "Content-Type": "application/json" };
  if (setup?.key) out.Authorization = `Bearer ${setup.key}`;
  const router = String(setup?.router || "").replace(/\/+$/, "");
  const p = providers.find((x) => x.headers && x.router === router);
  return { ...out, ...(p?.headers || {}) };
}
