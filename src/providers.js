// providers.js - the services a visitor can sign in with.
//
// Two kinds of sign-in, both ending with a key saved in this browser for this site:
//   redirect: OAuth 2.0 authorization code with PKCE (S256). The page goes to the
//             provider, the visitor approves a key, and the provider sends them back
//             with a one-time code that this tab swaps for the key.
//   popup:    the provider opens in a small window and hands the key back with
//             window.postMessage, which is accepted only from the provider's exact origin.
//
// Add your own with pkceProvider() or popupProvider(). Every URL can be overridden.

/**
 * @typedef {object} Region
 * @property {string} id
 * @property {string} label
 * @property {string} issuer      The `iss` the provider names in its reply (RFC 9207).
 * @property {string} authorizeUrl
 * @property {string} tokenUrl
 * @property {string} router      The OpenAI-compatible API a key of this region works at.
 */

/**
 * @typedef {object} Provider
 * @property {string} id
 * @property {"redirect"|"popup"} kind
 * @property {string} name
 * @property {string} [by]        Who runs it, shown under the name.
 * @property {string} [fact]      One line on what the visitor gets.
 * @property {string} router
 * @property {string} model
 * @property {string} [keyPrefix] Recognises a pasted key from this provider.
 * @property {string} [manageUrl] Where the visitor sees spending or revokes the key.
 * @property {string} [site]      The provider's site as visitors know it, e.g. "otari.ai".
 * @property {(ctx: {key: string, router: string, fetch: typeof fetch}) => Promise<{limit?: string}|null>} [describeKey]
 *   Optional: what the provider says about a key, such as its spending limit.
 * @property {(ctx: {key: string, router: string, fetch: typeof fetch}) => Promise<{valid: boolean|null, limit?: string, remaining?: string, expiresAt?: string}>} [checkKey]
 *   Optional: whether a saved key still works. Without it, the key is tried on `router`/models.
 * @property {(ctx: {key: string, router: string, fetch: typeof fetch}) => Promise<boolean>} [revokeKey]
 *   Optional: revoke a key at the provider, for providers that let a key revoke itself.
 * @property {KeyOptions} [keyOptions]
 *   What the sign-in lets this site suggest for the new key. Without it, the provider sets
 *   the key's limits on its own (e.g. a wallet's popup).
 * @property {Region[]} [regions]
 */

/**
 * @typedef {object} KeyOptions
 * @property {{default?: string, unit?: string, max?: number}} [limit]   The sign-in takes a spending limit (USD unless `unit` says).
 * @property {{default?: string, choices?: string[]}} [limitReset]  The sign-in takes how often that limit starts over ("daily", "weekly", "monthly").
 * @property {{default?: string, choices?: string[]}} [expiration]  The sign-in takes an expiry.
 */

import { LIMIT_RESETS } from "./store.js";

/** The expiries the Otari and OpenRouter consent screens take. */
export const EXPIRATIONS = ["1-hour", "1-day", "7-days", "30-days", "90-days", "180-days", "1-year", "never"];

/**
 * A redirect (OAuth + PKCE) sign-in provider.
 * @param {object} cfg
 * @param {string} cfg.id
 * @param {string} cfg.name
 * @param {(ctx: {challenge:string, state:string, redirectUri:string, clientId:string, region?:Region, keyLabel:string, limit?:string, limitReset?:string, expiration?:string}) => string} cfg.authorize
 *   Returns the provider URL to send the visitor to. `limit` and `expiration` are set only
 *   when the provider declares them in `keyOptions` and the site or visitor picked them.
 * @param {(ctx: {code:string, verifier:string, redirectUri:string, clientId:string, region?:Region, fetch: typeof fetch}) => Promise<string|{key: string, expiresAt?: string, limit?: string}>} cfg.exchange
 *   Swaps the one-time code for a key. It may also say when the key expires and its limit.
 * @param {string} [cfg.clientId]
 *   The client ID the provider registered for this site. Without it, the site's own origin
 *   is sent (Otari takes that; OpenRouter needs none).
 * @param {(params: URLSearchParams, region?: Region) => string|null} [cfg.checkReply]
 *   Returns a reason when the reply must be refused (wrong issuer...), else null.
 * @returns {Provider & {authorize: Function, exchange: Function, checkReply: Function, lifetimeMs: number}}
 */
// Spec: RFC 6749 §4.1 (authorization code grant) with RFC 7636 (PKCE), for public clients (RFC 9700 §2.1.1)
export function pkceProvider(cfg) {
  return {
    kind: "redirect",
    lifetimeMs: 30 * 60 * 1000,
    checkReply: () => null,
    ...cfg,
  };
}

/**
 * A popup sign-in provider that answers with window.postMessage.
 * @param {object} cfg
 * @param {string} cfg.id
 * @param {string} cfg.name
 * @param {string} cfg.origin   The only origin whose messages are accepted.
 * @param {(ctx: {siteOrigin: string}) => string} cfg.url  The popup's address.
 * @param {(data: any) => string|null} cfg.accept  Returns the key from a valid message, else null.
 * @returns {Provider & {origin: string, url: Function, accept: Function, features: string, lifetimeMs: number}}
 */
// Spec: HTML messaging (the provider's window posts the key to this origin)
export function popupProvider(cfg) {
  return {
    kind: "popup",
    features: "popup,width=480,height=760",
    lifetimeMs: 10 * 60 * 1000,
    ...cfg,
  };
}

export async function readJson(response) {
  try { return await response.json(); } catch { return null; }
}

export async function post(fetchFn, url, init, who) {
  let response;
  try {
    response = await fetchFn(url, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(15000), ...init });
  } catch {
    throw new Error(`could not reach ${who}`);
  }
  const reply = await readJson(response);
  if (!response.ok) {
    const reason = reply?.error_description || reply?.error?.message || (typeof reply?.error === "string" ? reply.error : "") || `${who} answered ${response.status}`;
    throw new Error(String(reason).replace(/\.$/, ""));
  }
  return reply;
}

/**
 * Otari, by Mozilla.ai. A site needs no app registration: its client ID is its own
 * origin. Each account region (US, EU) signs in, names itself as issuer and swaps
 * codes on its own host, and its keys only work at that region's API.
 * Addresses follow cognizant-ai-labs/agentic-web docs/providers/otari.md (Dec 2026).
 *
 * Its consent screen takes a suggested spending limit (USD) and expiry, which the visitor
 * can change or remove before approving. A key can revoke itself (RFC 7009 at
 * /oauth/apps/revoke), so a key this browser replaces is revoked.
 * @param {{model?: string, limit?: string|null, expiration?: string|null, us?: Partial<Region>, eu?: Partial<Region>}} [opts]
 *   limit/expiration: the defaults suggested when the site or visitor picks none ("5" and
 *   "30-days" unless set; null suggests none).
 */
// Spec: Otari provider guide (regions, issuers, limit and expiration); Open Agentic Web MVP 0.3 §4
export function otari(opts = {}) {
  const regions = [
    {
      id: "us", label: "US account",
      issuer: "https://api.otari.ai",
      authorizeUrl: "https://api.otari.ai/api/v1/oauth/apps/authorize",
      tokenUrl: "https://api.otari.ai/api/v1/oauth/apps/token",
      revokeUrl: "https://api.otari.ai/api/v1/oauth/apps/revoke",
      router: "https://api.otari.ai/api/v1",
      ...opts.us,
    },
    {
      id: "eu", label: "EU account",
      issuer: "https://eu.api.otari.ai",
      authorizeUrl: "https://eu.api.otari.ai/api/v1/oauth/apps/authorize",
      tokenUrl: "https://eu.api.otari.ai/api/v1/oauth/apps/token",
      revokeUrl: "https://eu.api.otari.ai/api/v1/oauth/apps/revoke",
      router: "https://eu.api.otari.ai/api/v1",
      ...opts.eu,
    },
  ];
  return pkceProvider({
    id: "otari",
    name: "Otari",
    by: "by Mozilla.ai",
    site: "otari.ai",
    icon: opts.icon === undefined ? "https://otari.ai/favicon.ico" : opts.icon,
    fact: "You set the spending limit and expiry",
    router: regions[0].router,
    model: opts.model || "alibaba/qwen3.8-flash",
    keyPrefix: "otk_",
    manageUrl: "https://otari.ai/dashboard#/keys",
    regions,
    // An EU key only works at the EU API; the US API answers 421.
    routerForKey: (key) => (String(key).startsWith("otk_v1_eu_") ? regions[1].router : regions[0].router),
    keyOptions: {
      limit: { default: opts.limit === undefined ? "5" : opts.limit ?? undefined },
      expiration: { default: opts.expiration === undefined ? "30-days" : opts.expiration ?? undefined, choices: EXPIRATIONS },
    },
    authorize({ challenge, state, redirectUri, clientId, region, limit, expiration }) {
      const url = new URL((region || regions[0]).authorizeUrl);
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("state", state);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      if (limit) url.searchParams.set("limit", limit);
      if (expiration) url.searchParams.set("expiration", expiration);
      return url.toString();
    },
    // Spec: RFC 7009 §2.1 (token and token_type_hint, form encoded)
    // RFC 7009: unknown and already revoked keys also answer 200.
    async revokeKey({ key, fetch }) {
      const region = String(key).startsWith("otk_v1_eu_") ? regions[1] : regions[0];
      const r = await fetch(region.revokeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: key, token_type_hint: "access_token" }),
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.timeout(10000),
      });
      return r.ok;
    },
    // Spec: RFC 9207 §2.4 (iss must be the issuer of the region asked)
    checkReply(params, region) {
      const iss = params.get("iss") || "";
      return iss === (region || regions[0]).issuer ? null : "the reply did not come from Otari's sign-in for your region";
    },
    // Spec: RFC 6749 §4.1.3 and RFC 7636 §4.5 (grant_type, code, redirect_uri, code_verifier)
    async exchange({ code, verifier, redirectUri, clientId, region, fetch }) {
      const reply = await post(fetch, (region || regions[0]).tokenUrl, {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", client_id: clientId, redirect_uri: redirectUri, code, code_verifier: verifier }),
      }, "Otari");
      const key = typeof reply?.access_token === "string" ? reply.access_token.trim() : "";
      if (!key) throw new Error("Otari sent no key");
      return key;
    },
  });
}

/**
 * OpenRouter. No app registration; the visitor approves a key named after the site.
 *
 * Its sign-in takes a suggested credit limit (USD) and expiry, which the visitor can change
 * before approving (both default to none). Its key endpoint reports a key's limit, what is
 * left and its expiry, so a saved key is checked there. A key can't revoke itself: the
 * visitor deletes it at openrouter.ai/settings/keys.
 * @param {{model?: string, limit?: string|null, expiration?: string|null}} [opts]
 *   limit/expiration: defaults to suggest when the site or visitor picks none.
 */
// Spec: OpenRouter OAuth PKCE (callback_url, code_challenge, key_label; limit and expiration not in its docs;
// state documented, but in practice only callback_url's own query comes back)
export function openrouter(opts = {}) {
  return pkceProvider({
    id: "openrouter",
    name: "OpenRouter",
    by: "Hundreds of models",
    site: "openrouter.ai",
    // OpenRouter offers its logos on openrouter.ai/brand.
    icon: opts.icon === undefined ? "https://openrouter.ai/favicon.ico" : opts.icon,
    fact: "Starts on free models with a daily limit",
    router: "https://openrouter.ai/api/v1",
    // openrouter/free picks one of the free models that is up, at random, so one busy free
    // model doesn't stop the visitor (openrouter.ai/docs/guides/routing/routers/free-router).
    model: opts.model || "openrouter/free",
    // Defaults of earlier versions: a key saved with one moves to the current default.
    retiredModels: ["google/gemma-4-31b-it:free"],
    keyPrefix: "sk-or-",
    manageUrl: "https://openrouter.ai/settings/keys",
    lifetimeMs: 10 * 60 * 1000,
    keyOptions: {
      limit: { default: opts.limit ?? undefined },
      expiration: { default: opts.expiration ?? undefined, choices: EXPIRATIONS },
    },
    // OpenRouter sends the visitor back to callback_url with ?code= and the callback URL's
    // own query, but not a top-level state, whatever its docs say. So the state rides in
    // callback_url itself, and a reply that still comes back without it is matched to this
    // tab's own sign-in (replyMayLackState); PKCE still ties the code to this tab.
    replyMayLackState: true,
    authorize({ challenge, state, redirectUri, keyLabel, limit, expiration }) {
      const url = new URL("https://openrouter.ai/auth");
      const callback = new URL(redirectUri);
      callback.searchParams.set("state", state);
      url.searchParams.set("callback_url", callback.toString());
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      if (keyLabel) url.searchParams.set("key_label", keyLabel.slice(0, 100));
      if (limit) url.searchParams.set("limit", limit);
      if (expiration) url.searchParams.set("expiration", expiration);
      return url.toString();
    },
    // OpenRouter's key endpoint reports the key's credit limit (null when it has none)
    // and how often it resets.
    async describeKey({ key, fetch }) {
      const c = await openrouterKeyInfo(key, fetch);
      return c.limit ? { limit: c.limit, ...(c.limitReset ? { limitReset: c.limitReset } : {}) } : null;
    },
    checkKey: ({ key, fetch }) => openrouterKeyInfo(key, fetch),
    // Spec: OpenRouter OAuth PKCE (POST /api/v1/auth/keys with code and code_verifier)
    async exchange({ code, verifier, fetch }) {
      const reply = await post(fetch, "https://openrouter.ai/api/v1/auth/keys", {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
      }, "OpenRouter");
      const key = typeof reply?.key === "string" ? reply.key.trim() : "";
      if (!key) throw new Error("OpenRouter sent no key");
      return key;
    },
  });
}

// Spec: OpenRouter key API (GET /api/v1/key)
// GET /api/v1/key: limit, limit_remaining and expires_at of the calling key.
async function openrouterKeyInfo(key, fetchFn) {
  let r;
  try {
    r = await fetchFn("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${key}` }, cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(10000) });
  } catch {
    return { valid: null };
  }
  if (r.status === 401 || r.status === 403) return { valid: false };
  if (!r.ok) return { valid: null };
  const d = (await readJson(r))?.data || {};
  const out = { valid: true };
  if (typeof d.limit === "number") out.limit = `$${d.limit.toFixed(2)}`;
  if (LIMIT_RESETS.includes(d.limit_reset)) out.limitReset = d.limit_reset;
  if (typeof d.limit_remaining === "number") {
    out.remaining = `$${d.limit_remaining.toFixed(2)}`;
    if (d.limit_remaining <= 0) out.valid = false;
  }
  if (typeof d.expires_at === "string" && d.expires_at) {
    out.expiresAt = d.expires_at;
    if (Date.parse(d.expires_at) <= Date.now()) out.valid = false;
  }
  return out;
}

/**
 * Packetwraith Pay: a prepaid credits wallet. The site must be registered with the
 * wallet (its `app` id and origin). The wallet's popup posts
 * {type: "billing:connected", app, api_key} to this exact origin, and the key is spent
 * at the wallet's model gateway. The wallet's own window sets what the key may spend, so this
 * site suggests no limit or expiry for it.
 * @param {{app: string, wallet?: string, router?: string, model?: string, services?: string[]}} opts
 */
// Spec: HTML messaging (billing:connected posted from the wallet's exact origin)
export function packetwraithPay(opts) {
  if (!opts?.app) throw new Error("packetwraithPay needs the app id the wallet registered for this site");
  const wallet = (opts.wallet || "https://pay.packetwraith.site").replace(/\/+$/, "");
  return popupProvider({
    id: "packetwraith-pay",
    name: "Packetwraith Pay",
    by: "Prepaid credits wallet",
    site: new URL(wallet).host,
    icon: opts.icon === undefined ? `${wallet}/favicon.ico` : opts.icon,
    fact: "Top up once, use across sites",
    origin: new URL(wallet).origin,
    router: opts.router || "https://llm.packetwraith.site/v1",
    model: opts.model || "tools",
    keyPrefix: "bk_",
    manageUrl: `${wallet}/`,
    url({ siteOrigin }) {
      const url = new URL(`${wallet}/`);
      url.searchParams.set("connect", opts.app);
      url.searchParams.set("origin", siteOrigin);
      url.searchParams.set("services", (opts.services || ["llm"]).join(","));
      return url.toString();
    },
    accept(data) {
      if (!data || data.type !== "billing:connected" || data.app !== opts.app) return null;
      return typeof data.api_key === "string" && data.api_key.trim() ? data.api_key.trim() : null;
    },
  });
}

/**
 * The default provider list: Otari and OpenRouter. Add packetwraithPay({app}) yourself, and
 * any of the optional ones in more-providers.js (NanoGPT, Poe, Hugging Face, Pollinations).
 */
export function defaultProviders() {
  return [otari(), openrouter()];
}

/** The provider a pasted key belongs to, from its prefix. */
export function providerForKey(providers, key) {
  const k = String(key || "").trim();
  // The longest matching prefix wins: "sk-or-" is OpenRouter's even though "sk-" is OpenAI's.
  return providers.filter((p) => p.keyPrefix && k.startsWith(p.keyPrefix)).sort((a, b) => b.keyPrefix.length - a.keyPrefix.length)[0] || null;
}
