// more-providers.js - optional sign-in providers. None is on by default: a site adds the
// ones it wants to its `providers` list, next to otari() and openrouter().
//
// Each one lets a visitor approve a key on the provider's own site with OAuth 2.0 + PKCE
// (S256), and comes back to the page with a one-time code that this tab swaps for the key.
// Addresses follow each provider's own documentation as of December 2026:
//   NanoGPT       docs.nano-gpt.com/api-reference/miscellaneous/oauth-pkce
//   Poe           creator.poe.com/docs/external-applications/sign-in-with-poe
//   Hugging Face  huggingface.co/docs/hub/oauth (scope inference-api)
//   Pollinations  github.com/pollinations/pollinations/blob/main/BRING_YOUR_OWN_POLLEN.md
//
// Poe and Hugging Face need a client ID that the site registers with them; NanoGPT needs
// none; Pollinations works without one but shows the site's App Key name when it has one.

import { EXPIRATIONS, pkceProvider, post } from "./providers.js";

// When a key that lives `seconds` from now expires, as an ISO date (undefined if unknown).
function expiresIn(seconds) {
  const n = Number(seconds);
  return Number.isFinite(n) && n > 0 ? new Date(Date.now() + n * 1000).toISOString() : undefined;
}

// valid: true when the provider accepts the key, false when it refuses it, null when it
// could not be asked (offline, or an answer that says nothing about the key).
async function bearerCheck(fetchFn, url, key, init = {}) {
  let r;
  try {
    r = await fetchFn(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${key}` }, cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(10000) });
  } catch {
    return { valid: null };
  }
  if (r.status === 401 || r.status === 403) return { valid: false };
  return { valid: r.ok ? true : null };
}

function needClientId(name, opts, where) {
  if (!opts?.clientId) throw new Error(`${name} needs the client ID you registered for this site (${where})`);
}

/**
 * NanoGPT. No app registration: its "shortcut" sign-in works like OpenRouter's. The visitor
 * can set a daily, weekly or monthly USD cap for the app on NanoGPT's consent screen (the
 * sign-in takes no suggestion from the site). The key it hands back is tied to this site's
 * origin. A key can revoke itself, so a key this browser replaces is revoked.
 * @param {{model?: string, scope?: string}} [opts]
 */
// Spec: NanoGPT OAuth PKCE (callback_url, code_challenge S256, scope, POST /api/v1/auth/keys)
export function nanogpt(opts = {}) {
  return pkceProvider({
    id: "nanogpt",
    name: "NanoGPT",
    by: "Pay-as-you-go, many models",
    site: "nano-gpt.com",
    icon: opts.icon === undefined ? "https://nano-gpt.com/favicon.ico" : opts.icon,
    fact: "You set a daily, weekly or monthly cap",
    router: "https://api.nano-gpt.com/api/v1",
    model: opts.model || "minimax/minimax-m2.7",
    keyPrefix: "sk-nano-",
    signInUrl: "https://nano-gpt.com/auth",
    lifetimeMs: 10 * 60 * 1000,
    authorize({ challenge, state, redirectUri, keyLabel }) {
      const url = new URL("https://nano-gpt.com/auth");
      url.searchParams.set("callback_url", redirectUri);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      // api.use is required: the key it gives is one that can spend.
      url.searchParams.set("scope", opts.scope || "api.use models.read");
      url.searchParams.set("state", state);
      if (keyLabel) url.searchParams.set("client_name", keyLabel.slice(0, 100));
      return url.toString();
    },
    async exchange({ code, verifier, fetch }) {
      const reply = await post(fetch, "https://nano-gpt.com/api/v1/auth/keys", {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grant_type: "authorization_code", code, code_verifier: verifier }),
      }, "NanoGPT");
      const key = typeof reply?.key === "string" ? reply.key : reply?.access_token;
      if (typeof key !== "string" || !key.trim()) throw new Error("NanoGPT sent no key");
      return key.trim();
    },
    // RFC 7009 style: an empty 200 when revoked.
    // Spec: RFC 7009 §2.1 (NanoGPT's revocation endpoint)
    async revokeKey({ key, fetch }) {
      const r = await fetch("https://nano-gpt.com/oauth/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: key, token_type_hint: "access_token" }),
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.timeout(10000),
      });
      return r.ok;
    },
  });
}

/**
 * Poe, by Quora. The site registers a client at poe.com/api/clients (its name and the exact
 * redirect URIs: the page that starts the sign-in, without query or hash) and passes its
 * client ID. The visitor can pick the key's expiry on Poe's consent screen, and Poe says
 * when it expires, which is kept with the key. Poe documents no way for a key to revoke
 * itself; the visitor sees and deletes it at poe.com/api/keys.
 * @param {{clientId: string, model?: string}} opts
 */
// Spec: Sign in with Poe (client_id, scope apikey:create, PKCE S256); RFC 6749 §4.1
export function poe(opts) {
  needClientId("poe()", opts, "poe.com/api/clients");
  return pkceProvider({
    id: "poe",
    name: "Poe",
    by: "by Quora",
    site: "poe.com",
    icon: opts.icon === undefined ? "https://poe.com/favicon.ico" : opts.icon,
    fact: "Uses your Poe points",
    clientId: opts.clientId,
    router: "https://api.poe.com/v1",
    model: opts.model || "GPT-4o-Mini",
    manageUrl: "https://poe.com/api/keys",
    signInUrl: "https://poe.com/oauth/authorize",
    lifetimeMs: 10 * 60 * 1000,
    authorize({ challenge, state, redirectUri, clientId }) {
      const url = new URL("https://poe.com/oauth/authorize");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", "apikey:create");
      url.searchParams.set("state", state);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      return url.toString();
    },
    async exchange({ code, verifier, redirectUri, clientId, fetch }) {
      const reply = await post(fetch, "https://api.poe.com/token", {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", client_id: clientId, code, redirect_uri: redirectUri, code_verifier: verifier }),
      }, "Poe");
      const key = typeof reply?.api_key === "string" ? reply.api_key.trim() : "";
      if (!key) throw new Error("Poe sent no key");
      return { key, expiresAt: expiresIn(reply.api_key_expires_in) };
    },
  });
}

/**
 * Hugging Face Inference Providers. The site registers an OAuth app at
 * huggingface.co/settings/applications/new (no secret: a public app, with the exact
 * redirect URIs), or serves a Client ID Metadata Document and passes its URL as the client
 * ID. The visitor approves "inference-api" for this site, and requests are billed to their
 * Hugging Face account (its free credits, then pay-as-you-go). The token says how long it
 * lasts; Hugging Face sets that, not the site. Hugging Face documents no revocation
 * endpoint; the visitor removes the app's access in their Hugging Face settings.
 * @param {{clientId: string, model?: string, scope?: string}} opts
 */
// Spec: Hugging Face OAuth (scope inference-api, PKCE); CIMD draft (client ID may be a metadata URL)
export function huggingface(opts) {
  needClientId("huggingface()", opts, "huggingface.co/settings/applications/new");
  return pkceProvider({
    id: "huggingface",
    name: "Hugging Face",
    by: "Inference Providers",
    site: "huggingface.co",
    // Hugging Face offers its logos for projects on huggingface.co/brand.
    icon: opts.icon === undefined ? "https://huggingface.co/favicon.ico" : opts.icon,
    fact: "Billed to your Hugging Face account",
    clientId: opts.clientId,
    router: "https://router.huggingface.co/v1",
    model: opts.model || "openai/gpt-oss-20b",
    signInUrl: "https://huggingface.co/oauth/authorize",
    lifetimeMs: 10 * 60 * 1000,
    authorize({ challenge, state, redirectUri, clientId }) {
      const url = new URL("https://huggingface.co/oauth/authorize");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", opts.scope || "openid inference-api");
      url.searchParams.set("state", state);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      return url.toString();
    },
    async exchange({ code, verifier, redirectUri, clientId, fetch }) {
      const reply = await post(fetch, "https://huggingface.co/oauth/token", {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", client_id: clientId, code, redirect_uri: redirectUri, code_verifier: verifier }),
      }, "Hugging Face");
      const key = typeof reply?.access_token === "string" ? reply.access_token.trim() : "";
      if (!key) throw new Error("Hugging Face sent no key");
      return { key, expiresAt: expiresIn(reply.expires_in) };
    },
    // The router's model list needs no key, so ask the Hub who the token belongs to.
    checkKey: ({ key, fetch }) => bearerCheck(fetch, "https://huggingface.co/oauth/userinfo", key),
  });
}

/** The expiries Pollinations takes, in days. */
const POLLINATIONS_DAYS = { "1-day": 1, "7-days": 7, "30-days": 30, "90-days": 90, "180-days": 180, "1-year": 365 };

/**
 * Pollinations ("Bring Your Own Pollen"). The visitor pays with their own pollen. The site
 * may pass its publishable App Key (pk_…) as client ID, made at enter.pollinations.ai/keys
 * with the exact redirect URIs; the consent screen then shows the site's name. The sign-in
 * takes a suggested budget (in pollen, at most 10 from a link) and expiry (in days), which
 * the visitor can change. The key has no refresh: Connect again once it expires. The visitor
 * revokes it in their Pollinations dashboard.
 * @param {{clientId?: string, model?: string, models?: string, limit?: string|null, expiration?: string|null}} [opts]
 *   limit/expiration: suggested when the site or visitor picks none ("5" pollen and
 *   "7-days" unless set; null suggests none, and Pollinations then uses those same defaults).
 */
// Spec: Pollinations BYOP (Bring Your Own Pollen: budget, expiry, models)
export function pollinations(opts = {}) {
  return pkceProvider({
    id: "pollinations",
    name: "Pollinations",
    by: "Bring your own pollen",
    site: "pollinations.ai",
    icon: opts.icon === undefined ? "https://pollinations.ai/favicon.ico" : opts.icon,
    fact: "You set the pollen budget and expiry",
    ...(opts.clientId ? { clientId: opts.clientId } : {}),
    router: "https://gen.pollinations.ai/v1",
    model: opts.model || "openai/gpt-5.4-nano",
    keyPrefix: "sk_",
    manageUrl: "https://enter.pollinations.ai",
    signInUrl: "https://enter.pollinations.ai/authorize",
    lifetimeMs: 10 * 60 * 1000,
    keyOptions: {
      limit: { default: opts.limit === undefined ? "5" : opts.limit ?? undefined, unit: "pollen", max: 10 },
      expiration: { default: opts.expiration === undefined ? "7-days" : opts.expiration ?? undefined, choices: EXPIRATIONS.filter((e) => e in POLLINATIONS_DAYS) },
    },
    authorize({ challenge, state, redirectUri, clientId, limit, expiration }) {
      const url = new URL("https://enter.pollinations.ai/authorize");
      url.searchParams.set("response_type", "code");
      if (opts.clientId) url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("state", state);
      url.searchParams.set("code_challenge", challenge);
      url.searchParams.set("code_challenge_method", "S256");
      url.searchParams.set("models", opts.models || "text");
      if (limit) url.searchParams.set("budget", limit);
      if (expiration && POLLINATIONS_DAYS[expiration]) url.searchParams.set("expiry", String(POLLINATIONS_DAYS[expiration]));
      return url.toString();
    },
    async exchange({ code, verifier, redirectUri, clientId, fetch }) {
      const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier });
      if (opts.clientId) body.set("client_id", clientId);
      const reply = await post(fetch, "https://enter.pollinations.ai/api/oauth/token", {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      }, "Pollinations");
      const key = typeof reply?.access_token === "string" ? reply.access_token.trim() : "";
      if (!key) throw new Error("Pollinations sent no key");
      return { key, expiresAt: expiresIn(reply.expires_in) };
    },
    // Model lists need no key, so ask who the key belongs to.
    checkKey: ({ key, fetch }) => bearerCheck(fetch, "https://enter.pollinations.ai/api/oauth/userinfo", key),
  });
}

/** Every optional provider that needs no registration, for a quick start: NanoGPT and Pollinations. */
export function moreProviders() {
  return [nanogpt(), pollinations()];
}
