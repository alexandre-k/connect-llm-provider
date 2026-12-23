// models.js - which models can't be used right now, and calling a model.
//
// A model can be listed by the provider and still refuse requests for a while: OpenRouter's
// free models, for one, answer 429 when the upstream provider's shared pool is full. When a
// call to a model answers 429 or 503, the model is marked busy until its Retry-After (or a
// few minutes), so the panel leaves it out of its model list and switches back to it once
// the time is up. Kept in localStorage for this site, shared by every tab.

import { headersFor } from "./key-providers.js";

const ITEM = "connect-llm-provider:busy-models";
const DEFAULT_WAIT_MS = 5 * 60 * 1000;
const MAX_WAIT_MS = 60 * 60 * 1000;
export const MODEL_STATUS_EVENT = "llm-model-status";

const keyOf = (router, model) => `${String(router || "").replace(/\/+$/, "")}|${model}`;

function read() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(ITEM) || "{}");
    const now = Date.now();
    return Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {}).filter(([, v]) => typeof v?.until === "number" && v.until > now));
  } catch {
    return {};
  }
}
const listeners = new Set();
/** Run `fn` whenever a model is marked busy or usable in this tab. Returns an unsubscribe. */
export function onModelStatus(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function write(map) {
  try { globalThis.localStorage?.setItem(ITEM, JSON.stringify(map)); } catch {}
  for (const fn of listeners) { try { fn(); } catch {} }
  try { globalThis.dispatchEvent?.(new CustomEvent(MODEL_STATUS_EVENT)); } catch {}
}

/**
 * Mark a model busy at a router until `retryAfterMs` from now (5 minutes when not given,
 * one hour at most).
 */
export function markModelBusy(router, model, { retryAfterMs, status } = {}) {
  if (!router || !model) return;
  const wait = Math.min(Math.max(Number(retryAfterMs) || DEFAULT_WAIT_MS, 1000), MAX_WAIT_MS);
  const map = read();
  map[keyOf(router, model)] = { until: Date.now() + wait, ...(status ? { status } : {}) };
  write(map);
}

// Models that answered a check or a call, so the panel can list only models that work.
// Kept for a few hours, then checked again.
const WORKS = "connect-llm-provider:working-models";
const WORKS_FOR_MS = 6 * 60 * 60 * 1000;
function readWorks() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(WORKS) || "{}");
    const old = Date.now() - WORKS_FOR_MS;
    return Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {}).filter(([, at]) => typeof at === "number" && at > old));
  } catch {
    return {};
  }
}
function writeWorks(map) {
  try { globalThis.localStorage?.setItem(WORKS, JSON.stringify(map)); } catch {}
}
/** Note that a model answered, so it's listed as working for a few hours. */
export function markModelWorks(router, model) {
  if (!router || !model) return;
  const map = readWorks();
  map[keyOf(router, model)] = Date.now();
  writeWorks(map);
  clearModelBusy(router, model);
}
/** Whether a model answered a check or a call in the last few hours. */
export function modelWorks(router, model) {
  return !!readWorks()[keyOf(router, model)];
}
function forgetWorks(router, model) {
  const map = readWorks();
  if (!(keyOf(router, model) in map)) return;
  delete map[keyOf(router, model)];
  writeWorks(map);
}

/**
 * Ask a model for a few tokens, to learn whether it answers this key now. A model that
 * answers is noted as working; one that answers 429 or 5xx is busy for its Retry-After,
 * and one that answers any other error (402 no credit, 404 no route, 400 refused) is left
 * out for an hour. 401 and 403 are about the key, not the model, so they mark nothing.
 * A model that gives no answer within `timeoutMs` is busy for a few minutes (reason "timeout").
 * @returns {Promise<{ok: boolean, status?: number, reason?: "unreachable"|"timeout"}>}
 */
// Spec: OpenAI chat completions API (POST /chat/completions, max_tokens or max_completion_tokens)
export async function checkModel(setup, { providers = [], fetch: fetchFn = globalThis.fetch?.bind(globalThis), timeoutMs = 20000 } = {}) {
  // OpenAI's own API takes max_completion_tokens; the others take max_tokens.
  const limit = /(^|\.)openai\.com$/.test(hostOf(setup.router)) ? { max_completion_tokens: 16 } : { max_tokens: 16 };
  let r;
  try {
    r = await fetchFn(`${setup.router.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: headersFor(setup, providers),
      body: JSON.stringify({ model: setup.model, messages: [{ role: "user", content: "Say OK." }], ...limit }),
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    // No answer in time is about the model, not the server: a free model that waits for a
    // shared pool can take longer than the check allows. It sits out a few minutes, so the
    // next check tries another model.
    if (e?.name === "TimeoutError") {
      markModelBusy(setup.router, setup.model, { retryAfterMs: DEFAULT_WAIT_MS, status: 0 });
      return { ok: false, reason: "timeout" };
    }
    return { ok: false, reason: "unreachable" };
  }
  if (r.ok) markModelWorks(setup.router, setup.model);
  else if (r.status !== 401 && r.status !== 403) {
    forgetWorks(setup.router, setup.model);
    const transient = [429, 500, 502, 503, 504].includes(r.status);
    markModelBusy(setup.router, setup.model, { retryAfterMs: transient ? retryAfterMs(r) : MAX_WAIT_MS, status: r.status });
  }
  return { ok: r.ok, status: r.status };
}
function hostOf(url) {
  try { return new URL(url).hostname; } catch { return ""; }
}

/** Mark a model usable again, e.g. after a call to it worked. */
export function clearModelBusy(router, model) {
  const map = read();
  if (!(keyOf(router, model) in map)) return;
  delete map[keyOf(router, model)];
  write(map);
}

/** When a model at a router is busy until (ms since epoch), or 0 when it's usable. */
export function modelBusyUntil(router, model) {
  return read()[keyOf(router, model)]?.until || 0;
}

/** The soonest time a busy model comes back, or 0 when none is busy. */
export function nextModelReturn() {
  const times = Object.values(read()).map((v) => v.until);
  return times.length ? Math.min(...times) : 0;
}

/** How long a reply asks to wait (Retry-After in seconds or as a date), in ms, or undefined. */
// Spec: RFC 9110 §10.2.3 (Retry-After: seconds or an HTTP date)
export function retryAfterMs(response) {
  const v = response?.headers?.get?.("retry-after");
  if (!v) return undefined;
  const s = Number(v);
  if (Number.isFinite(s)) return s * 1000;
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : Math.max(t - Date.now(), 0);
}

/**
 * Note what a call to a model came to. 429 (rate-limited) and 500, 502, 503, 504 (unavailable) mark the
 * model busy for its Retry-After; 402 (no credit for it) and 404 (no route to it) for an
 * hour; a success marks it usable again. Call it after your own fetch, or use
 * callModel(), which does it for you.
 * @returns {boolean} true when the model was marked busy
 */
// Spec: RFC 9110 §15.5.3, §15.6 (402, 429 via RFC 6585, 5xx)
export function reportModelResult(setup, response) {
  if (!setup?.router || !setup?.model || !response) return false;
  // 500, 502 and 504 too: the provider couldn't reach the model just now.
  if ([429, 500, 502, 503, 504].includes(response.status)) {
    forgetWorks(setup.router, setup.model);
    markModelBusy(setup.router, setup.model, { retryAfterMs: retryAfterMs(response), status: response.status });
    return true;
  }
  // 402: the account can't pay for this model; 404: the provider has no route to it now.
  // Neither clears up in minutes, so the model stays out of the list for an hour.
  if (response.status === 402 || response.status === 404) {
    forgetWorks(setup.router, setup.model);
    markModelBusy(setup.router, setup.model, { retryAfterMs: MAX_WAIT_MS, status: response.status });
    return true;
  }
  if (response.ok) markModelWorks(setup.router, setup.model);
  return false;
}

/**
 * POST {router}/chat/completions with the setup's key, model and headers, and note whether
 * the model is busy. Returns the fetch Response; read it as you would your own.
 * @param {{key?: string, router: string, model: string}} setup  e.g. store.active()
 * @param {object} body  the chat completions body, without `model` (the setup's is used)
 * @param {{providers?: any[], fetch?: typeof fetch, signal?: AbortSignal}} [opts]
 *   providers: the panel's list, so a provider's own headers (Anthropic's) are sent
 */
// Spec: OpenAI chat completions API (POST /chat/completions); Fetch CORS (credentials omitted)
export async function callModel(setup, body, { providers = [], fetch: fetchFn = globalThis.fetch?.bind(globalThis), signal } = {}) {
  const r = await fetchFn(`${setup.router.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: headersFor(setup, providers),
    body: JSON.stringify({ ...body, model: setup.model }),
    credentials: "omit",
    ...(signal ? { signal } : {}),
  });
  reportModelResult(setup, r);
  return r;
}
