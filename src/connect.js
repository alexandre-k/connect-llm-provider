// connect.js - running an OAuth sign-in, finishing it, and testing the key it gave.
//
// Rules this file keeps (Open Agentic Web MVP Profile 0.3, sections 4 and 5, and the
// providers' own sign-in rules):
// - a key never goes in a URL; only a one-time code does, and it leaves the address bar
//   before anything else happens;
// - only the tab that started a sign-in finishes it (state + PKCE verifier kept in that
//   tab's sessionStorage), and the reply's state and issuer are checked;
// - a key is sent only to the model address it belongs to.
//
// A redirect (PKCE) sign-in opens in a new tab or window by default, so the page keeps its
// state. That window comes back to this site with the code, hands it to the tab that
// started the sign-in and closes. If the browser blocks the window, the sign-in runs in
// the same tab instead.
//
// How the window that comes back knows it is the sign-in window, and reaches the tab that
// opened it, does not depend on window.opener: a provider that sends
// Cross-Origin-Opener-Policy cuts the window off from this page, and some browsers then
// refuse window.close() from inside it. So:
// - the state carries a marker (POPUP_STATE), and the opening tab also notes the state in
//   localStorage (no verifier there), so the window is recognised even if a browser did
//   not copy this tab's sessionStorage into it;
// - the code goes back over BroadcastChannel, window.opener and a localStorage "storage"
//   event, whichever arrives first; only same-origin pages can use any of them;
// - the tab that opened the window closes it too, while it still holds a live handle.
//
// A key this browser already holds for a provider is reused: Connect checks the saved key
// with the provider and only opens a sign-in when there is none, or the provider no longer
// accepts it.

import { challengeFor, randomText, redirectSignInAvailability } from "./pkce.js";
import { createStore, LIMIT_RESETS } from "./store.js";

const PENDING_ITEM = "connect-llm-provider-pending-v1";
// localStorage: { [state]: startedAt } for sign-ins running in their own window.
const WINDOWS_ITEM = "connect-llm-provider-windows-v1";
// localStorage: the reply a sign-in window hands back when no other channel works.
const REPLY_ITEM = "connect-llm-provider-reply-v1";
const ACK_ITEM = "connect-llm-provider-ack-v1";
const CHANNEL = "connect-llm-provider-v1";
// A state that starts with this marks a sign-in running in its own window.
const POPUP_STATE = "bcp.";
const WINDOW_NOTE_LIFETIME_MS = 35 * 60 * 1000;

/**
 * Error codes in results. `messageFor()` in strings.js turns them into words.
 * @typedef {"denied"|"cancelled"|"popup_blocked"|"state_mismatch"|"wrong_issuer"|"expired"|"exchange_failed"|"storage_blocked"|"insecure"|"framed"|"no_popup"|"save_failed"|"saved_key_invalid"} ErrorCode
 */

/**
 * @typedef {object} SignInResult
 * @property {"connected"|"cancelled"|"failed"|"relayed"} status
 * @property {string} providerId
 * @property {ErrorCode} [code]
 * @property {string} [reason]   The provider's own words, when it gave any.
 * @property {import("./store.js").Profile} [profile]
 * @property {boolean} [reused]  Connected with a key this browser already held: no new key was made.
 * @property {boolean} [closed]  With "relayed": whether this window managed to close itself.
 */

/** Whether a provider's sign-in can run on this page, and why not. */
export function availability(provider) {
  // A pasted key needs no sign-in window, but a provider that refuses web pages can only
  // be used through the site's relay.
  if (provider.kind === "key") return provider.browser === false && !provider.relayed ? { ok: false, reason: "server_only" } : { ok: true };
  // The visitor's own server (ownServer()): only its address and key are needed.
  if (provider.kind === "endpoint") return { ok: true };
  if (provider.kind === "redirect") return redirectSignInAvailability();
  if (typeof globalThis.open !== "function") return { ok: false, reason: "no_popup" };
  return { ok: true };
}

/** The label a provider shows for the new key, e.g. "Altera News (news.example.org)". */
export function keyLabelFor(siteName) {
  const host = globalThis.location?.host || "";
  return siteName ? `${siteName} (${host})` : host;
}

/** The host the visitor signs in on, for "Continue to …" and the waiting message. */
export function signInHost(provider, regionId) {
  const region = provider.regions?.find((r) => r.id === regionId) || provider.regions?.[0];
  try {
    if (provider.kind === "popup") return new URL(provider.origin).host;
    return new URL(provider.signInUrl || region?.authorizeUrl || provider.router).host;
  } catch {
    return "";
  }
}

// ── key limits ───────────────────────────────────────────────────────────────

/** The key expiries the OAuth sign-ins of Otari and OpenRouter accept. */
export const KEY_EXPIRATIONS = ["1-hour", "1-day", "7-days", "30-days", "90-days", "180-days", "1-year", "never"];

/**
 * A spending limit and expiry to suggest for a provider's new key, checked against what the
 * provider takes. Anything it does not take is dropped. The visitor can still change both
 * on the provider's own consent screen.
 * @param {any} provider
 * @param {{limit?: string|number|null, expiration?: string|null, limitReset?: string|null}} [asked]
 * @returns {{limit?: string, expiration?: string, limitReset?: string}}
 */
export function keyOptionsFor(provider, asked = {}) {
  const caps = provider?.keyOptions;
  if (!caps) return {};
  const out = {};
  const limit = "limit" in asked ? asked.limit : caps.limit?.default;
  if (caps.limit && limit !== undefined && limit !== null && String(limit).trim() !== "") {
    const n = Number(String(limit).trim().replace(/^\$/, ""));
    const max = Number(caps.limit.max) > 0 ? Number(caps.limit.max) : 1_000_000;
    if (Number.isFinite(n) && n > 0 && n < 1_000_000) out.limit = String(Math.round(Math.min(n, max) * 100) / 100);
  }
  const expiration = "expiration" in asked ? asked.expiration : caps.expiration?.default;
  if (caps.expiration && expiration && (caps.expiration.choices || KEY_EXPIRATIONS).includes(expiration)) out.expiration = expiration;
  // How often the limit starts over: only with a limit, and only a period the provider takes.
  const limitReset = "limitReset" in asked ? asked.limitReset : caps.limitReset?.default;
  if (caps.limitReset && out.limit && limitReset && (caps.limitReset.choices || LIMIT_RESETS).includes(limitReset)) out.limitReset = limitReset;
  return out;
}

// ── saved keys ───────────────────────────────────────────────────────────────

/** The model address a provider's key for this region goes to. */
function routerFor(provider, regionId) {
  return provider.regions?.find((r) => r.id === regionId)?.router || provider.router;
}

/**
 * The key this browser already holds for a provider (and account region), or null.
 * @param {any} provider
 * @param {{store?: ReturnType<typeof createStore>, regionId?: string}} [opts]
 * @returns {import("./store.js").Profile|null}
 */
export function savedKeyFor(provider, { store = createStore(), regionId } = {}) {
  // An own server has no address of its own: its setups are under "Saved in this browser".
  if (provider.kind === "endpoint") return null;
  const router = routerFor(provider, regionId).replace(/\/+$/, "");
  const mine = store.load().profiles.filter((p) => p.key && p.provider === provider.id);
  return mine.find((p) => p.router === router)
    // A provider without regions may still route a key elsewhere (routerForKey).
    || (!provider.regions?.length ? mine[0] : null)
    || null;
}

/**
 * Ask the provider whether a saved key still works.
 * valid: true (works), false (refused, expired or revoked), null (could not tell, e.g. offline).
 * @returns {Promise<{valid: boolean|null, limit?: string, remaining?: string, expiresAt?: string}>}
 */
export async function checkSavedKey(provider, profile, { fetch: fetchFn = globalThis.fetch?.bind(globalThis), timeoutMs = 8000 } = {}) {
  if (!profile?.key) return { valid: false };
  if (profile.expiresAt && Date.parse(profile.expiresAt) <= Date.now()) return { valid: false };
  if (provider.checkKey) {
    try {
      const r = await provider.checkKey({ key: profile.key, router: profile.router, fetch: fetchFn });
      if (r && typeof r.valid !== "undefined") return r;
    } catch {}
  }
  const t = await testConnection(profile.router, profile.key, { fetch: fetchFn, timeoutMs });
  if (t.reason === "refused") return { valid: false };
  if (t.ok) return { valid: true };
  return { valid: null };
}

// ── pending sign-in ──────────────────────────────────────────────────────────

function readPending() {
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING_ITEM) || "null");
    for (const f of ["providerId", "verifier", "state", "path", "search", "hash"]) if (typeof p?.[f] !== "string") return null;
    return typeof p.startedAt === "number" ? p : null;
  } catch {
    return null;
  }
}
function takePending() {
  const p = readPending();
  try { sessionStorage.removeItem(PENDING_ITEM); } catch {}
  return p;
}

/** Whether this tab is waiting for, or coming back from, a sign-in it started. */
export function hasPendingSignIn() {
  if (readPending()) return true;
  // A sign-in window whose browser did not copy the opening tab's sessionStorage.
  const params = new URLSearchParams(globalThis.location?.search || "");
  return (params.has("code") || params.has("error")) && isWindowState(params.get("state") || "");
}

function readWindowNotes() {
  try {
    const raw = JSON.parse(localStorage.getItem(WINDOWS_ITEM) || "{}");
    const now = Date.now();
    return Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {})
      .filter(([, t]) => typeof t === "number" && now - t < WINDOW_NOTE_LIFETIME_MS));
  } catch {
    return {};
  }
}
function writeWindowNotes(notes) {
  try {
    if (Object.keys(notes).length) localStorage.setItem(WINDOWS_ITEM, JSON.stringify(notes));
    else localStorage.removeItem(WINDOWS_ITEM);
  } catch {}
}
function noteWindow(state) { writeWindowNotes({ ...readWindowNotes(), [state]: Date.now() }); }
function forgetWindow(state) {
  const notes = readWindowNotes();
  if (state in notes) { delete notes[state]; writeWindowNotes(notes); }
}
function isWindowState(state) {
  return !!state && (state.startsWith(POPUP_STATE) || Object.hasOwn(readWindowNotes(), state));
}

// Write the pending sign-in synchronously, before any window opens: a browser copies this
// tab's sessionStorage into a window it opens at that moment, so the window then holds
// the verifier and can finish the sign-in itself if this tab has gone.
// Spec: RFC 7636 §4.1 (a fresh verifier per sign-in, kept in this tab); RFC 6749 §10.12 and RFC 9700 §4.7 (one-time state)
function writePending(provider, { regionId, mode }) {
  const region = provider.regions?.find((r) => r.id === regionId) || provider.regions?.[0];
  const pending = {
    providerId: provider.id,
    regionId: region?.id || "",
    mode,
    verifier: randomText(32),
    state: (mode === "popup" ? POPUP_STATE : "") + randomText(16),
    path: location.pathname,
    search: location.search,
    hash: location.hash,
    startedAt: Date.now(),
  };
  try {
    sessionStorage.setItem(PENDING_ITEM, JSON.stringify(pending));
  } catch {
    throw Object.assign(new Error("storage_blocked"), { code: "storage_blocked" });
  }
  if (mode === "popup") noteWindow(pending.state);
  return pending;
}

// A popup sign-in whose window was blocked runs in this tab: same verifier, new state.
function switchToRedirect(pending) {
  forgetWindow(pending.state);
  const next = { ...pending, mode: "redirect", state: pending.state.slice(POPUP_STATE.length) || randomText(16) };
  try { sessionStorage.setItem(PENDING_ITEM, JSON.stringify(next)); } catch {}
  return next;
}

// The client ID a provider registered for this site, or the site's own origin (Otari).
// Spec: Otari provider guide (the site's origin is its client ID); CIMD draft (a metadata document URL may be the client ID)
function clientIdFor(provider) {
  return typeof provider.clientId === "string" && provider.clientId ? provider.clientId : location.origin;
}

// Spec: RFC 6749 §4.1.1 (authorization request); RFC 7636 §4.3 (code_challenge sent); RFC 9700 §4.1 (exact redirect URI)
async function authorizeUrl(provider, pending, { siteName, limit, expiration, limitReset }) {
  const region = provider.regions?.find((r) => r.id === pending.regionId) || provider.regions?.[0];
  const challenge = await challengeFor(pending.verifier);
  return provider.authorize({
    challenge,
    state: pending.state,
    region,
    clientId: clientIdFor(provider),
    redirectUri: location.origin + location.pathname,
    keyLabel: keyLabelFor(siteName),
    ...keyOptionsFor(provider, { ...(limit !== undefined ? { limit } : {}), ...(expiration !== undefined ? { expiration } : {}), ...(limitReset !== undefined ? { limitReset } : {}) }),
  });
}

const WINDOW_FEATURES = "popup,width=520,height=760";

/**
 * Start a sign-in with a provider. Call it from a click.
 *
 * With `reuse` (the default), a key this browser already holds for the provider (and
 * region) is checked with the provider first. If it still works it is used again, and no
 * new key is made (result `reused: true`). If the provider refuses it, it is removed and
 * the result is `failed` with code `saved_key_invalid`: a second click makes a new key.
 * `reuse: false` always makes a new key.
 *
 * Redirect (PKCE) provider: opens the provider in a new window and resolves once that
 * window hands back the code and the key is saved. If the window is blocked, or `sameTab`
 * is set, this page goes to the provider instead; call finishSignIn() at the next load.
 * Popup provider: opens its window and waits for its message.
 *
 * `limit` (USD) and `expiration` (one of KEY_EXPIRATIONS) are suggested for the new key
 * where the provider takes them (provider.keyOptions); the visitor can change both on the
 * provider's consent screen.
 *
 * @param {any} provider
 * @param {{regionId?: string, siteName?: string, store?: ReturnType<typeof createStore>, fetch?: typeof fetch, sameTab?: boolean, reuse?: boolean, limit?: string|number|null, expiration?: string|null, limitReset?: string|null, revokeReplaced?: boolean}} [opts]
 * @returns {{done: Promise<SignInResult>, reopen: () => boolean, cancel: () => void}}
 */
export function startSignIn(provider, opts = {}) {
  const { store = createStore(), fetch: fetchFn = globalThis.fetch?.bind(globalThis), reuse = true } = opts;
  if (reuse) {
    const saved = savedKeyFor(provider, { store, regionId: opts.regionId });
    if (saved && !(saved.expiresAt && Date.parse(saved.expiresAt) <= Date.now())) return reuseSaved(provider, saved, { store, fetch: fetchFn });
  }
  if (provider.kind === "popup") return startPopupSignIn(provider, opts);
  return startRedirectSignIn(provider, opts);
}

function reuseSaved(provider, saved, { store, fetch: fetchFn }) {
  const base = { providerId: provider.id };
  let cancelled = false;
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  checkSavedKey(provider, saved, { fetch: fetchFn }).then((check) => {
    if (cancelled) return;
    if (check.valid === false) {
      store.remove(saved.id);
      return resolveDone({ ...base, status: "failed", code: "saved_key_invalid" });
    }
    // Works, or could not be checked (offline): use it; the connection test will say.
    const details = {};
    if (check.limit) details.limit = check.limit;
    if (check.expiresAt) details.expiresAt = check.expiresAt;
    if (check.limitReset) details.limitReset = check.limitReset;
    // A key saved with a default model the provider has since retired gets the current one.
    const model = (provider.retiredModels?.includes(saved.model) || !isChatModel(saved.model)) && provider.model ? provider.model : saved.model;
    const profile = store.upsert({ ...saved, ...details, model }, { select: true });
    if (profile) store.applyToTab(profile);
    resolveDone(profile ? { ...base, status: "connected", reused: true, profile } : { ...base, status: "failed", code: "save_failed" });
  });
  return {
    done,
    reopen: () => false,
    cancel() { cancelled = true; resolveDone({ ...base, status: "cancelled", code: "cancelled" }); },
  };
}

function startRedirectSignIn(provider, opts) {
  const { store = createStore(), fetch: fetchFn = globalThis.fetch?.bind(globalThis), sameTab = false } = opts;
  const base = { providerId: provider.id };
  let win = null;
  let url = "";
  let finish = null;
  let cancelled = false;
  let pending = null;
  const features = provider.features || WINDOW_FEATURES;
  const done = new Promise((resolve) => {
    const avail = redirectSignInAvailability();
    if (!avail.ok) return resolve({ ...base, status: "failed", code: avail.reason });
    try {
      pending = writePending(provider, { regionId: opts.regionId, mode: sameTab ? "redirect" : "popup" });
    } catch (e) {
      return resolve({ ...base, status: "failed", code: e.code || "storage_blocked" });
    }
    // Open the window now, inside the click, so the browser lets it through; the
    // provider's address follows once the PKCE challenge is ready.
    if (!sameTab) {
      try { win = globalThis.open("", `llm-${provider.id}`, features); } catch { win = null; }
      // A blocker can hand back a window it has already closed.
      if (win?.closed) win = null;
      if (!win) pending = switchToRedirect(pending);
    }
    authorizeUrl(provider, pending, opts).then((u) => {
      url = u;
      if (cancelled) return;
      if (!win) { location.assign(url); return; }
      try { win.location.href = url; } catch { win = globalThis.open(url, `llm-${provider.id}`, features); }
      const listeners = [];
      let settled = false;
      let timer = null;
      finish = (r) => {
        if (settled) return;
        settled = true;
        for (const off of listeners) { try { off(); } catch {} }
        clearTimeout(timer);
        forgetWindow(pending.state);
        // The window may be gone before it cleans up after itself.
        for (const item of [REPLY_ITEM, ACK_ITEM]) {
          try { if (JSON.parse(localStorage.getItem(item) || "null")?.state === pending.state) localStorage.removeItem(item); } catch {}
        }
        // This tab opened the window, so it may close it while it still holds a live
        // handle (the window's own close() can be refused after a cross-origin trip).
        try { win?.close(); } catch {}
        resolve(r);
      };
      const onCallback = async (search, reply) => {
        const params = new URLSearchParams(search || "");
        if (params.get("state") !== pending.state || settled) return; // not ours
        reply({ state: pending.state });
        // This tab's own copy of the sign-in, so a later sign-in in another part of the page
        // can't swap it; the stored one is dropped if it is still this one.
        if (readPending()?.state === pending.state) takePending();
        finish(await completeCallback(provider, pending, params, { store, fetch: fetchFn, revokeReplaced: opts.revokeReplaced }));
      };
      try {
        // Spec: HTML messaging (BroadcastChannel, same origin only)
        const channel = new BroadcastChannel(CHANNEL);
        channel.onmessage = (ev) => {
          if (ev.data?.type === "callback") onCallback(ev.data.search, (m) => channel.postMessage({ type: "ack", ...m }));
        };
        listeners.push(() => channel.close());
      } catch {}
      const onMessage = (ev) => {
        // Spec: HTML messaging (postMessage: check the sender's origin); RFC 9700 §4.17
        if (ev.origin !== location.origin || ev.data?.type !== "connect-llm-provider:callback") return;
        onCallback(ev.data.search, (m) => { try { ev.source?.postMessage({ type: "connect-llm-provider:ack", ...m }, location.origin); } catch {} });
      };
      addEventListener("message", onMessage);
      listeners.push(() => removeEventListener("message", onMessage));
      const onStorage = (ev) => {
        if (ev.key !== REPLY_ITEM || !ev.newValue) return;
        let reply = null;
        try { reply = JSON.parse(ev.newValue); } catch {}
        if (reply?.state !== pending.state) return;
        onCallback(reply.search, (m) => { try { localStorage.setItem(ACK_ITEM, JSON.stringify({ ...m, at: Date.now() })); } catch {} });
      };
      addEventListener("storage", onStorage);
      listeners.push(() => removeEventListener("storage", onStorage));
      // A reply that arrived before this tab listened (or while it slept) waits in storage.
      try {
        const early = JSON.parse(localStorage.getItem(REPLY_ITEM) || "null");
        if (early?.state === pending.state) onStorage({ key: REPLY_ITEM, newValue: JSON.stringify(early) });
      } catch {}
      timer = setTimeout(() => { takePending(); finish({ ...base, status: "failed", code: "expired" }); }, provider.lifetimeMs);
    }).catch((e) => {
      try { win?.close(); } catch {}
      forgetWindow(pending.state);
      resolve({ ...base, status: "failed", code: e.code || "storage_blocked" });
    });
  });
  return {
    done,
    // "Open tab again": the same sign-in, so the code still matches this tab's verifier.
    reopen() {
      if (!url) return false;
      win = globalThis.open(url, `llm-${provider.id}`, features);
      return !!win;
    },
    cancel() {
      cancelled = true;
      takePending();
      if (pending) forgetWindow(pending.state);
      try { win?.close(); } catch {}
      if (finish) finish({ ...base, status: "cancelled", code: "cancelled" });
    },
  };
}

/** A same-tab redirect sign-in (0.1 API). */
export async function startRedirect(provider, opts = {}) {
  const avail = redirectSignInAvailability();
  if (!avail.ok) throw Object.assign(new Error(avail.reason), { code: avail.reason });
  const pending = writePending(provider, { regionId: opts.regionId, mode: "redirect" });
  location.assign(await authorizeUrl(provider, pending, opts));
}

// Put the address back as it was before the sign-in, so the code leaves the address bar
// (and the history entry) before any network call.
// Spec: RFC 9700 §4.2.4 and §4.3.1 (the code leaves the address bar and history before any network call)
function restoreAddress(pending, params) {
  let address;
  if (pending && location.pathname === pending.path) {
    address = pending.path + pending.search + pending.hash;
  } else {
    for (const n of ["code", "state", "iss", "error", "error_description"]) params.delete(n);
    const q = params.toString();
    address = location.pathname + (q ? `?${q}` : "") + location.hash;
  }
  try { history.replaceState(history.state, "", address); } catch {}
}

async function completeCallback(provider, pending, params, { store, fetch: fetchFn, revokeReplaced }) {
  const base = { providerId: provider.id };
  const region = provider.regions?.find((r) => r.id === pending.regionId) || provider.regions?.[0];
  const code = params.get("code") || "";
  const error = params.get("error") || "";
  if (!code) {
    // Spec: RFC 6749 §4.1.2.1 (error and error_description in the reply)
    if (error === "access_denied") return { ...base, status: "cancelled", code: "denied" };
    return { ...base, status: "cancelled", code: "cancelled", reason: params.get("error_description") || undefined };
  }
  // Spec: RFC 6749 §10.12 and RFC 9700 §4.7 (state must match)
  if (params.get("state") !== pending.state) return { ...base, status: "failed", code: "state_mismatch" };
  // Spec: RFC 9207 §2.4 (the issuer in the reply must be the one asked)
  if (provider.checkReply(params, region)) return { ...base, status: "failed", code: "wrong_issuer" };
  if (Date.now() - pending.startedAt > provider.lifetimeMs) return { ...base, status: "failed", code: "expired" };
  let key;
  let details = {};
  try {
    // Spec: RFC 6749 §4.1.3 (code swapped at the token endpoint); RFC 7636 §4.5 (code_verifier sent)
    const got = await provider.exchange({
      code,
      verifier: pending.verifier,
      region,
      clientId: clientIdFor(provider),
      redirectUri: location.origin + pending.path,
      fetch: fetchFn,
    });
    // A provider may also say when the key expires and what it may spend.
    if (got && typeof got === "object") {
      key = typeof got.key === "string" ? got.key.trim() : "";
      if (typeof got.expiresAt === "string" && !Number.isNaN(Date.parse(got.expiresAt))) details.expiresAt = got.expiresAt;
      if (typeof got.limit === "string" && got.limit) details.limit = got.limit;
      if (typeof got.limitReset === "string" && got.limitReset) details.limitReset = got.limitReset;
    } else {
      key = typeof got === "string" ? got.trim() : "";
    }
    if (!key) throw new Error(`${provider.name} sent no key`);
  } catch (e) {
    return { ...base, status: "failed", code: "exchange_failed", reason: e.message };
  }
  const profile = saveConnected(store, provider, key, region, { fetch: fetchFn, revokeReplaced, details });
  return profile ? { ...base, status: "connected", profile } : { ...base, status: "failed", code: "save_failed" };
}

/**
 * Run once, early, on every page load, before anything reads the saved setup.
 *
 * - In the window a sign-in opened: hands the code to the tab that started it and closes
 *   (status "relayed"; `closed` says whether the browser let it close). If that tab is
 *   gone, it finishes the sign-in itself.
 * - In a tab that came back from a same-tab sign-in: swaps the code for a key and saves it.
 * - Otherwise it does nothing and returns null. A page's own ?code= is left alone.
 *
 * @param {{providers: any[], store?: ReturnType<typeof createStore>, fetch?: typeof fetch, relayWaitMs?: number}} opts
 * @returns {Promise<SignInResult|null>}
 */
export async function finishSignIn({ providers, store = createStore(), fetch: fetchFn = globalThis.fetch?.bind(globalThis), relayWaitMs = 4000 }) {
  const params = new URLSearchParams(location.search);
  const looksLikeReply = params.has("code") || params.has("error");
  // Browsers copy sessionStorage into a window a page opens. That copy must not finish
  // the sign-in while the tab that started it is still there.
  const copy = readPending();
  // A provider that drops the state from its reply (replyMayLackState): a code that comes
  // back with no state, to a tab or window holding a sign-in with that provider, belongs
  // to that sign-in. The code is still useless without that sign-in's PKCE verifier.
  // Spec: RFC 9700 §2.1.1 (PKCE protects the redirect against CSRF when the server supports it)
  if (looksLikeReply && !params.has("state") && copy && !expired(copy, providers)
    && providers.some((p) => p.id === copy.providerId && p.kind === "redirect" && p.replyMayLackState)) {
    params.set("state", copy.state);
  }
  const state = params.get("state") || "";
  // This page is a sign-in window coming back when its state says so, when the tab that
  // opened it noted that state, or when this tab's own pending sign-in ran in a window
  // (a window never comes back to the tab that opened it).
  if (looksLikeReply && (isWindowState(state) || (copy?.mode === "popup" && params.has("state")))) {
    const search = `?${params}`;
    restoreAddress(copy, params);
    if (await relay(search, state, relayWaitMs)) {
      try { sessionStorage.removeItem(PENDING_ITEM); } catch {}
      return { providerId: copy?.providerId || "", status: "relayed", closed: await closeSelf() };
    }
    // The opening tab is gone: finish here, with this window's copy of the sign-in.
    forgetWindow(state);
    const own = takePending();
    const provider = own && providers.find((p) => p.id === own.providerId && p.kind === "redirect");
    if (!provider || own.state !== state) return { providerId: own?.providerId || "", status: "failed", code: own ? "state_mismatch" : "expired" };
    return completeCallback(provider, own, new URLSearchParams(search), { store, fetch: fetchFn });
  }
  if (!copy || copy.mode === "popup") return null;
  takePending();
  const provider = providers.find((p) => p.id === copy.providerId && p.kind === "redirect");
  restoreAddress(copy, params);
  if (!provider) return null;
  if (!looksLikeReply) return Date.now() - copy.startedAt > provider.lifetimeMs ? null : { providerId: provider.id, status: "cancelled", code: "cancelled" };
  return completeCallback(provider, copy, params, { store, fetch: fetchFn });
}

// Whether a pending sign-in is older than its provider allows.
function expired(pending, providers) {
  const provider = providers.find((p) => p.id === pending.providerId);
  return !provider || Date.now() - pending.startedAt > provider.lifetimeMs;
}

// Close this sign-in window. True once it is closed; a browser may refuse, e.g. after a
// provider's Cross-Origin-Opener-Policy turned it into a window no script opened.
async function closeSelf() {
  try { globalThis.close(); } catch {}
  await new Promise((r) => setTimeout(r, 150));
  return !!globalThis.closed;
}

// Hand the reply to the tab that started the sign-in; true once it answers.
function relay(search, state, waitMs) {
  return new Promise((resolve) => {
    let channel = null;
    let t = null;
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(t);
      try { channel?.close(); } catch {}
      removeEventListener("message", onAck);
      removeEventListener("storage", onStorageAck);
      try { localStorage.removeItem(REPLY_ITEM); } catch {}
      resolve(ok);
    };
    const onAck = (ev) => { if (ev.origin === location.origin && ev.data?.type === "connect-llm-provider:ack" && ev.data.state === state) done(true); };
    const onStorageAck = (ev) => {
      if (ev.key !== ACK_ITEM || !ev.newValue) return;
      try { if (JSON.parse(ev.newValue).state === state) { localStorage.removeItem(ACK_ITEM); done(true); } } catch {}
    };
    addEventListener("message", onAck);
    addEventListener("storage", onStorageAck);
    try {
      channel = new BroadcastChannel(CHANNEL);
      channel.onmessage = (ev) => { if (ev.data?.type === "ack" && ev.data.state === state) done(true); };
      channel.postMessage({ type: "callback", search });
    } catch {}
    // Spec: HTML messaging (postMessage to this exact origin only)
    try { globalThis.opener?.postMessage({ type: "connect-llm-provider:callback", search }, location.origin); } catch {}
    // Last resort for browsers without BroadcastChannel and windows cut off from their
    // opener. The code is single-use and useless without the opening tab's verifier.
    try { localStorage.setItem(REPLY_ITEM, JSON.stringify({ state, search, at: Date.now() })); } catch {}
    t = setTimeout(() => done(false), waitMs);
  });
}

function startPopupSignIn(provider, { store = createStore(), fetch: fetchFn, revokeReplaced } = {}) {
  const base = { providerId: provider.id };
  let win = null;
  let finish = null;
  const done = new Promise((resolve) => {
    win = globalThis.open(provider.url({ siteOrigin: location.origin }), `llm-${provider.id}`, provider.features);
    if (!win) return resolve({ ...base, status: "failed", code: "popup_blocked" });
    let settled = false;
    let poll = null;
    let timer = null;
    finish = (r) => {
      if (settled) return;
      settled = true;
      removeEventListener("message", onMessage);
      clearInterval(poll);
      clearTimeout(timer);
      resolve(r);
    };
    const onMessage = (ev) => {
      // Spec: HTML messaging (only the wallet's exact origin and window); RFC 9700 §4.17
      if (ev.origin !== provider.origin || ev.source !== win) return;
      const key = provider.accept(ev.data);
      if (!key) return;
      const profile = saveConnected(store, provider, key, undefined, { fetch: fetchFn, revokeReplaced });
      finish(profile ? { ...base, status: "connected", profile } : { ...base, status: "failed", code: "save_failed" });
    };
    addEventListener("message", onMessage);
    // A closed window without a message means the visitor gave up. Give a late message
    // a moment to arrive first.
    poll = setInterval(() => { if (win.closed) setTimeout(() => finish({ ...base, status: "cancelled", code: "cancelled" }), 400); }, 500);
    timer = setTimeout(() => finish({ ...base, status: "failed", code: "expired" }), provider.lifetimeMs);
  });
  return {
    done,
    reopen() { try { win?.focus(); } catch {} return !!win && !win.closed; },
    cancel() { try { win?.close(); } catch {} finish?.({ ...base, status: "cancelled", code: "cancelled" }); },
  };
}

/** A popup sign-in (0.1 API). */
export function startPopup(provider, opts) {
  return startPopupSignIn(provider, opts).done;
}

function saveConnected(store, provider, key, region, { fetch: fetchFn, revokeReplaced = true, details = {} } = {}) {
  const router = provider.routerForKey?.(key) || region?.router || provider.router;
  const regionLabel = region && provider.regions?.length > 1 && region.id !== provider.regions[0].id ? ` ${region.id.toUpperCase()}` : "";
  const before = store.load().profiles.find((p) => p.provider === provider.id && p.router === router.replace(/\/+$/, ""));
  const profile = store.upsert({
    name: provider.name + regionLabel,
    provider: provider.id,
    key,
    router,
    model: provider.model,
    // A new key: what the old one said about its limit and expiry no longer holds.
    limit: details.limit,
    expiresAt: details.expiresAt,
    limitReset: details.limitReset,
  }, { select: true });
  if (profile) store.applyToTab(profile);
  // The key this one replaces in this browser would otherwise stay alive, unused, on the
  // provider. Revoke it where the provider lets a key revoke itself.
  if (profile && revokeReplaced && before?.key && before.key !== key) revokeKey(provider, before, { fetch: fetchFn });
  return profile;
}

/**
 * Revoke a key at the provider, where the provider lets a key revoke itself (Otari).
 * Resolves true when revoked, false when the provider can't or refused.
 */
// Spec: RFC 7009 §2 (revoke a key where the provider offers it)
export async function revokeKey(provider, profile, { fetch: fetchFn = globalThis.fetch?.bind(globalThis) } = {}) {
  if (!provider?.revokeKey || !profile?.key) return false;
  try {
    return !!(await provider.revokeKey({ key: profile.key, router: profile.router, fetch: fetchFn }));
  } catch {
    return false;
  }
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Check a model address before a key is sent to it.
 * @param {string} value
 * @param {{key?: string}} [opts]
 * @returns {{ok: true, url: string} | {ok: false, reason: "empty"|"invalid"|"scheme"|"mixed"|"key-in-url"}}
 */
export function checkAddress(value, { key = "" } = {}) {
  const raw = String(value || "").trim();
  if (!raw) return { ok: false, reason: "empty" };
  let url;
  try { url = new URL(raw); } catch { return { ok: false, reason: "invalid" }; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, reason: "scheme" };
  // The key belongs in a header, never in the address (spec 4: no credentials in URLs).
  const k = String(key || "").trim();
  if (url.username || url.password || (k && raw.includes(k)) || /[?&](api[_-]?key|key|token|access_token)=/i.test(url.search)) {
    return { ok: false, reason: "key-in-url" };
  }
  // A secure page may not call plain http, except this computer's own address.
  if (url.protocol === "http:" && globalThis.location?.protocol === "https:" && !LOOPBACK.has(url.hostname)) {
    return { ok: false, reason: "mixed" };
  }
  return { ok: true, url: url.toString().replace(/\/+$/, "") };
}

/**
 * Ask an OpenAI-compatible server for its models, with the key if there is one.
 * @param {string} router
 * @param {string} [key]
 * @param {{fetch?: typeof fetch, timeoutMs?: number}} [opts]
 * @returns {Promise<{ok: boolean, status?: number, ms?: number, models: string[], reason?: "refused"|"unreachable"|"timeout"|"http"}>}
 */
// Models that make pictures, sound or embeddings can't answer a chat, so the list leaves
// them out: by what the provider says the model outputs, and else by well-known names.
const NOT_CHAT = /(^|[/:_-])(image|images|banana|dall-?e|gpt-image|flux|imagen|sora|veo|tts|whisper|transcribe|embed|embedding|embeddings|moderation|stable-diffusion|sdxl|seedream|recraft|ideogram|kling|lyria|music)([/:._-]|\d|$)/i;
// Spec: OpenRouter models API (architecture.output_modalities); NanoGPT models API
export function isChatModel(m) {
  if (typeof m === "string") return !NOT_CHAT.test(m);
  const id = m?.id || m?.name || "";
  const out = m?.architecture?.output_modalities || m?.output_modalities;
  if (Array.isArray(out) && out.length && !out.includes("text")) return false;
  const modality = m?.architecture?.modality || m?.modality;
  if (typeof modality === "string" && modality.includes("->") && !modality.split("->")[1].includes("text")) return false;
  if (typeof m?.type === "string" && /^(image|embedding|embeddings|audio|video|moderation|tts|stt)$/i.test(m.type)) return false;
  return !NOT_CHAT.test(id);
}

// Spec: OpenAI chat completions API (GET /models); Fetch CORS (credentials omitted)
export async function testConnection(router, key = "", { fetch: fetchFn = globalThis.fetch?.bind(globalThis), timeoutMs = 15000, headers: extra = {} } = {}) {
  const t0 = performance.now();
  const headers = { ...extra, ...(key ? { Authorization: `Bearer ${key}` } : {}) };
  let r;
  try {
    r = await fetchFn(`${router.replace(/\/+$/, "")}/models`, { headers, cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    // A server that is slow to answer is not one the page can't reach: say which it was.
    return { ok: false, models: [], reason: e?.name === "TimeoutError" ? "timeout" : "unreachable" };
  }
  const ms = Math.round(performance.now() - t0);
  if (r.status === 401 || r.status === 403) return { ok: false, status: r.status, ms, models: [], reason: "refused" };
  // Some servers publish no model list; they still answered.
  if (r.status === 404 || r.status === 405) return { ok: true, status: r.status, ms, models: [] };
  if (!r.ok) return { ok: false, status: r.status, ms, models: [], reason: "http" };
  let body = null;
  try { body = await r.json(); } catch {}
  const list = Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : [];
  // A model the provider marks unavailable (NanoGPT's paused ones: available false) is left out.
  // Spec: NanoGPT models API (available: false marks a paused model)
  const usable = list.filter((m) => isChatModel(m) && m?.available !== false);
  const idOf = (m) => (typeof m === "string" ? m : m?.id || m?.name || "").replace(/^models\//, "");
  const models = [...new Set(usable.map(idOf).filter(Boolean))].sort();
  // What a check needs to try free and cheap models first: the price per million tokens
  // where the list gives one (OpenRouter's and NanoGPT's do).
  const prices = {};
  for (const m of usable) {
    const id = idOf(m);
    const pr = m?.pricing;
    const total = pr ? Number(pr.prompt || 0) + Number(pr.completion || 0) : NaN;
    if (id && Number.isFinite(total)) prices[id] = total;
  }
  return { ok: true, status: r.status, ms, models, prices };
}

/**
 * Save a key the visitor pasted for a `keyProvider`, once the provider has accepted it.
 * The key is checked against the provider's model list first, so a mistyped or revoked
 * key, or a provider that refuses this page, is never saved.
 * @returns {Promise<{providerId: string, status: "connected", profile: object, models: string[]} | {providerId: string, status: "error", code: string, httpStatus?: number}>}
 */
// Spec: OpenAI chat completions API (a pasted key is checked with GET /models before it is saved)
export async function connectWithKey(provider, key, { store = createStore(), fetch: fetchFn } = {}) {
  const k = String(key || "").trim();
  if (!k || /\s/.test(k)) return { providerId: provider.id, status: "error", code: "key_empty" };
  if (provider.keyPrefix && !k.startsWith(provider.keyPrefix)) return { providerId: provider.id, status: "error", code: "key_prefix" };
  if (!availability(provider).ok) return { providerId: provider.id, status: "error", code: "server_only" };
  const r = await testConnection(provider.router, k, { headers: provider.headers, ...(fetchFn ? { fetch: fetchFn } : {}) });
  if (!r.ok) return { providerId: provider.id, status: "error", code: r.reason === "refused" ? "key_refused" : r.reason === "http" ? "key_http" : "key_unreachable", httpStatus: r.status };
  let profile;
  try {
    profile = store.upsert({ name: provider.name, provider: provider.id, key: k, router: provider.router, model: provider.model }, { select: true });
    store.applyToTab(profile);
  } catch {
    return { providerId: provider.id, status: "error", code: "save_failed" };
  }
  if (!profile) return { providerId: provider.id, status: "error", code: "save_failed" };
  return { providerId: provider.id, status: "connected", profile, models: r.models };
}

/** Whether an address is this computer's own (localhost), where a model server often takes no key. */
export function isLocalAddress(value) {
  try {
    const host = new URL(String(value || "").trim()).hostname.toLowerCase();
    return LOOPBACK.has(host) || host.endsWith(".localhost");
  } catch {
    return false;
  }
}

/**
 * Save the visitor's own OpenAI-compatible server (an `ownServer()` provider) once it
 * answers. The address is checked first (checkAddress), the server's model list next, so
 * an address that doesn't answer, or a key it refuses, is never saved. A server on this
 * computer may take no key; any other needs one.
 * @param {any} provider  ownServer()
 * @param {{address: string, key?: string, model?: string}} entry  what the visitor typed
 * @returns {Promise<{providerId: string, status: "connected", profile: object, models: string[]} | {providerId: string, status: "error", code: string, httpStatus?: number}>}
 */
// Spec: OpenAI chat completions API (GET /models checks the server before it is saved)
export async function connectWithEndpoint(provider, entry = {}, { store = createStore(), fetch: fetchFn } = {}) {
  const fail = (code, extra = {}) => ({ providerId: provider.id, status: "error", code, ...extra });
  const k = String(entry.key || "").trim();
  if (/\s/.test(k)) return fail("key_empty");
  const addr = checkAddress(entry.address, { key: k });
  if (!addr.ok) return fail(`address_${addr.reason}`);
  if (!k && !isLocalAddress(addr.url)) return fail("key_needed");
  const r = await testConnection(addr.url, k, { headers: provider.headers, ...(fetchFn ? { fetch: fetchFn } : {}) });
  if (!r.ok) return fail(r.reason === "refused" ? "key_refused" : r.reason === "http" ? "key_http" : "server_unreachable", { httpStatus: r.status });
  const model = String(entry.model || "").trim() || provider.model || r.models[0] || "";
  if (!model) return fail("model_needed");
  let profile;
  try {
    profile = store.upsert({ name: provider.name, provider: provider.id, key: k, router: addr.url, model }, { select: true });
    store.applyToTab(profile);
  } catch {
    return fail("key_save_failed");
  }
  if (!profile) return fail("key_save_failed");
  return { providerId: provider.id, status: "connected", profile, models: r.models };
}
