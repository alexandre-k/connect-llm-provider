// key-providers.js - optional providers that have no sign-in for websites. None is on by
// default. The visitor makes an API key on the provider's own site and pastes it into the
// panel; the panel checks it against the provider's model list before it saves it in this
// browser. Every one of them speaks the OpenAI chat completions API.
//
// A pasted key is an account key: it has whatever limits the visitor set on it at the
// provider, and nothing more. Prefer the OAuth providers when they fit; they make a key just
// for this site, often with a spending limit and an expiry.
//
// Some providers refuse requests from web pages (no CORS), so a key can't be used from the
// browser at all. Those are marked `browser: false` and show as unavailable unless the site
// passes `relay`: the address of its own server that forwards requests to the provider.
// A relay sees the key, so say so to your visitors. See docs/references.md for the sources.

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

const opt = (opts) => ({ ...(opts.model ? { model: opts.model } : {}), ...(opts.relay ? { relay: opts.relay } : {}) });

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
    keyUrl: "https://console.x.ai", browser: true, ...opt(opts),
  });
}

/** DeepSeek. Browser use is not documented. Its keys start with sk- like OpenAI's. */
export function deepseek(opts = {}) {
  return keyProvider({
    id: "deepseek", name: "DeepSeek", by: "platform.deepseek.com", fact: "Paste a key from the DeepSeek platform",
    router: "https://api.deepseek.com/v1", model: "deepseek-chat",
    keyUrl: "https://platform.deepseek.com/api_keys", browser: null, ...opt(opts),
  });
}

/** Mistral. Its API refuses web pages, so it needs the site's relay. */
export function mistral(opts = {}) {
  return keyProvider({
    id: "mistral", name: "Mistral", by: "La Plateforme", fact: "Paste a key from the Mistral console",
    router: "https://api.mistral.ai/v1", model: "mistral-small-latest",
    keyUrl: "https://console.mistral.ai/api-keys", browser: false, ...opt(opts),
  });
}

/** Groq. Its API refuses web pages, so it needs the site's relay. */
export function groq(opts = {}) {
  return keyProvider({
    id: "groq", name: "Groq", by: "Fast open models", fact: "Paste a key from the Groq console",
    router: "https://api.groq.com/openai/v1", model: "llama-3.1-8b-instant", keyPrefix: "gsk_",
    keyUrl: "https://console.groq.com/keys", browser: false, ...opt(opts),
  });
}

/** Together AI. Its API refuses web pages, so it needs the site's relay. */
export function together(opts = {}) {
  return keyProvider({
    id: "together", name: "Together AI", by: "Open models", fact: "Paste a key from your Together AI account",
    router: "https://api.together.xyz/v1", model: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
    keyUrl: "https://api.together.ai/settings/api-keys", browser: false, ...opt(opts),
  });
}

/** Fireworks AI. Browser use is not documented. */
export function fireworks(opts = {}) {
  return keyProvider({
    id: "fireworks", name: "Fireworks AI", by: "Open models", fact: "Paste a key from your Fireworks account",
    router: "https://api.fireworks.ai/inference/v1", model: "accounts/fireworks/models/llama-v3p1-8b-instruct", keyPrefix: "fw_",
    keyUrl: "https://fireworks.ai/account/api-keys", browser: null, ...opt(opts),
  });
}

/** Cerebras. Browser use is not documented. */
export function cerebras(opts = {}) {
  return keyProvider({
    id: "cerebras", name: "Cerebras", by: "Fast inference", fact: "Paste a key from Cerebras Cloud",
    router: "https://api.cerebras.ai/v1", model: "llama3.1-8b", keyPrefix: "csk-",
    keyUrl: "https://cloud.cerebras.ai", browser: null, ...opt(opts),
  });
}

/** All ten, in the order the demo shows them. Pass `relay` per provider to the factories instead. */
export function keyProviders() {
  return [openai(), anthropic(), gemini(), xai(), deepseek(), mistral(), groq(), together(), fireworks(), cerebras()];
}

/**
 * The headers a request to a saved setup needs: the key as a bearer token, JSON, and any
 * header its provider asks for from a browser (Anthropic's, for one).
 * @param {{key?: string, router?: string}} setup  e.g. store.active()
 * @param {Array<{router?: string, headers?: Record<string,string>}>} [providers]
 */
export function headersFor(setup, providers = []) {
  const out = { "Content-Type": "application/json" };
  if (setup?.key) out.Authorization = `Bearer ${setup.key}`;
  const router = String(setup?.router || "").replace(/\/+$/, "");
  const p = providers.find((x) => x.headers && x.router === router);
  return { ...out, ...(p?.headers || {}) };
}
