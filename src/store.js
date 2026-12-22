// store.js - saved AI setups ("profiles") in this browser, for this site only.
//
// The default storage keys and shape are the ones the nsDeploy / agentic-web browser
// runtime reads (byok.js), so a site that runs that runtime picks up a setup saved
// here with no glue code. Keys are never written to URLs or cookies.

const DEFAULTS = {
  // Spec: Open Agentic Web MVP 0.3 §4 (where the browser runtime reads a visitor's setups)
  storeKey: "nsweb-byok-profiles-v1",
  tabKeyItem: "nsweb-byok-tab-key",
  tabRouterItem: "nsweb-byok-router",
  tabModelItem: "nsweb-byok-model",
  // Older nsDeploy pages keep a loose key here; cleared with the tab setup.
  looseKeyItem: "nsweb-byok-key",
};
import { DEFAULT_ITERATIONS, checkKey, deriveKey, newSalt, open, seal, sealCheck } from "./vault.js";

const VERSION = 1;

// Encrypted saved keys: per store, the derived AES key while unlocked, and the keys this
// tab has in plain text (decrypted, or saved while locked and not sealed yet). Never persisted.
const vaults = new Map();
const vaultOf = (storeKey) => {
  if (!vaults.has(storeKey)) vaults.set(storeKey, { key: null, plain: new Map(), sealedFor: new Map() });
  return vaults.get(storeKey);
};
const MAX_PROFILES = 12;

/**
 * @typedef {object} Profile
 * @property {string} id
 * @property {string} name
 * @property {string} key       The credential. Only ever sent to `router`.
 * @property {string} model
 * @property {string} router    OpenAI-compatible base URL, e.g. https://api.otari.ai/api/v1
 * @property {string} [provider] Provider id that made it (otari, openrouter, ...).
 * @property {string} [limit]    The key's spending limit as the provider reported it, e.g. "$5.00".
 * @property {string} [expiresAt] When the key expires (ISO 8601), when the provider said.
 * @property {boolean} runner
 * @property {string} updatedAt
 */

/**
 * Create a store. Pass other item names to keep setups apart from the nsDeploy runtime.
 * @param {Partial<typeof DEFAULTS> & {local?: Storage, session?: Storage}} [options]
 */
export function createStore(options = {}) {
  const names = { ...DEFAULTS, ...options };
  const local = () => options.local || globalThis.localStorage;
  const session = () => options.session || globalThis.sessionStorage;

  const readRaw = () => {
    try { return normalizeStore(JSON.parse(local().getItem(names.storeKey) || "null")) || empty(); }
    catch { return empty(); }
  };
  const persist = (store) => { try { local().setItem(names.storeKey, JSON.stringify(store)); } catch {} };
  // With encryption on, a profile's key comes from this tab's memory: "" (and locked: true)
  // until the visitor unlocks.
  const read = () => {
    const s = readRaw();
    if (!s.vault) return s;
    const v = vaultOf(names.storeKey);
    return { ...s, profiles: s.profiles.map((p) => {
      const key = v.plain.get(p.id) || "";
      return { ...p, key, ...(!key && p.sealed ? { locked: true } : {}) };
    }) };
  };
  const write = (store) => {
    const normalized = normalizeStore(store) || empty();
    if (!normalized.vault) { persist(normalized); return normalized; }
    // Encryption on: keys never reach localStorage in plain text. Each new or changed key
    // stays in memory until it is sealed, which happens right away while unlocked.
    const v = vaultOf(names.storeKey);
    const ids = new Set(normalized.profiles.map((p) => p.id));
    for (const id of [...v.plain.keys()]) if (!ids.has(id)) { v.plain.delete(id); v.sealedFor.delete(id); }
    let toSeal = false;
    for (const p of normalized.profiles) {
      if (!p.key) continue;
      v.plain.set(p.id, p.key);
      if (v.sealedFor.get(p.id) !== p.key) toSeal = true;
    }
    persist({ ...normalized, profiles: normalized.profiles.map((p) => {
      const { key, ...rest } = p;
      // A sealed copy of an older key is dropped, so it can't come back after a reload.
      if (key && v.sealedFor.get(p.id) !== key) delete rest.sealed;
      return { ...rest, key: "" };
    }) });
    if (toSeal && v.key) sealPending();
    return read();
  };
  // Seal every key this tab holds that has no sealed copy yet.
  const sealPending = async () => {
    const v = vaultOf(names.storeKey);
    if (!v.key) return;
    const key = v.key;
    for (const [id, plain] of [...v.plain]) {
      if (v.sealedFor.get(id) === plain) continue;
      const sealed = await seal(key, plain);
      const s = readRaw();
      const p = s.profiles.find((x) => x.id === id);
      if (!p || v.key !== key || v.plain.get(id) !== plain) continue;
      p.sealed = sealed;
      persist(s);
      v.sealedFor.set(id, plain);
    }
  };

  return {
    names,
    /** @returns {{version:number, selectedId:string, updatedAt:string, profiles: Profile[]}} */
    load: read,
    /** @returns {Profile|null} */
    selected() {
      const s = read();
      return s.profiles.find((p) => p.id === s.selectedId) || null;
    },
    /**
     * Save or update a setup. A profile with the same provider and router as an
     * existing one replaces it, so connecting twice does not add a second row.
     * @param {Partial<Profile>} profile
     * @param {{select?: boolean}} [opts]
     * @returns {Profile|null}
     */
    upsert(profile, { select = true } = {}) {
      const s = read();
      const now = new Date().toISOString();
      let id = profile.id || "";
      if (!id && profile.provider) {
        id = s.profiles.find((p) => p.provider === profile.provider && p.router === profile.router)?.id || "";
      }
      id = id || newId();
      const existing = s.profiles.find((p) => p.id === id) || {};
      const next = normalizeProfile({ ...existing, ...profile, id, updatedAt: now });
      if (!next) return null;
      const profiles = [next, ...s.profiles.filter((p) => p.id !== id)].slice(0, MAX_PROFILES);
      write({ ...s, selectedId: select ? id : s.selectedId, updatedAt: now, profiles });
      return next;
    },
    /** Remove one setup. If it was in use, nothing is selected afterwards. */
    remove(id) {
      const s = read();
      const profiles = s.profiles.filter((p) => p.id !== id);
      const selectedId = s.selectedId === id ? "" : s.selectedId;
      if (s.selectedId === id) this.applyToTab(null);
      return write({ ...s, selectedId, updatedAt: new Date().toISOString(), profiles });
    },
    /** Delete every saved setup and this tab's applied setup (and turn encryption off). */
    clear() {
      try { local().removeItem(names.storeKey); } catch {}
      vaults.delete(names.storeKey);
      this.applyToTab(null);
      return empty();
    },
    /**
     * Stop using the setup in use, but keep it saved, so connecting to the same provider
     * again reuses its key instead of making a new one.
     */
    deselect() {
      this.applyToTab(null);
      return this.select("");
    },
    /** Select a saved setup ("" selects none, which means the site's built-in helper). */
    select(id) {
      const s = read();
      const selectedId = s.profiles.some((p) => p.id === id) ? id : "";
      return write({ ...s, selectedId, updatedAt: new Date().toISOString() });
    },
    /**
     * Pin a setup to this tab (sessionStorage), as the nsDeploy runtime does, so another
     * tab cannot pair this tab's key with a different router. null clears it.
     * The router item is written last, because it marks the setup as complete.
     * @param {{key?: string, router?: string, model?: string} | null} setup
     */
    applyToTab(setup) {
      for (const n of [names.tabRouterItem, names.tabModelItem, names.tabKeyItem, names.looseKeyItem]) {
        try { session().removeItem(n); } catch {}
      }
      if (!setup) return;
      try {
        if (setup.key) {
          session().setItem(names.tabKeyItem, setup.key);
          session().setItem(names.looseKeyItem, setup.key);
        }
        session().setItem(names.tabModelItem, setup.model || "");
        session().setItem(names.tabRouterItem, setup.router || "");
      } catch {
        this.applyToTab(null);
      }
    },
    /** The setup this tab uses: the one pinned to it, else the selected saved one. null means the site's built-in model. */
    active() {
      try {
        const router = session().getItem(names.tabRouterItem);
        if (router !== null) {
          const key = session().getItem(names.tabKeyItem) || "";
          // An empty setup pinned to the tab means the site's built-in model.
          if (!router && !key) return null;
          return { key, router, model: session().getItem(names.tabModelItem) || "" };
        }
      } catch {}
      const p = this.selected();
      return p && !p.locked ? { key: p.key, router: p.router, model: p.model } : null;
    },

    // ── encryption at rest (optional) ────────────────────────────────────────

    /** "off", "locked" (encrypted, passphrase not given in this tab) or "unlocked". */
    encryption() {
      if (!readRaw().vault) return "off";
      return vaultOf(names.storeKey).key ? "unlocked" : "locked";
    },
    /**
     * Encrypt every saved key with a passphrase, and every key saved from now on. The
     * passphrase is not stored: it is needed again on each visit (unlock()).
     */
    // Spec: Web Crypto and RFC 8018 (see vault.js); OWASP Password Storage
    async enableEncryption(passphrase, { iterations = DEFAULT_ITERATIONS } = {}) {
      if (!passphrase) throw new Error("A passphrase is needed");
      const s = read();
      if (s.vault) throw new Error("Saved keys are already encrypted");
      const salt = newSalt();
      const key = await deriveKey(passphrase, salt, iterations);
      const v = vaultOf(names.storeKey);
      v.key = key;
      const profiles = [];
      for (const p of s.profiles) {
        if (!p.key) { profiles.push(p); continue; }
        profiles.push({ ...p, sealed: await seal(key, p.key) });
        v.plain.set(p.id, p.key);
        v.sealedFor.set(p.id, p.key);
      }
      write({ ...s, profiles, vault: { v: 1, kdf: "PBKDF2-SHA-256", iterations, salt, check: await sealCheck(key) } });
    },
    /** Unlock the saved keys in this tab. Resolves false for a wrong passphrase. */
    async unlock(passphrase) {
      const s = readRaw();
      if (!s.vault) return true;
      const key = await deriveKey(passphrase, s.vault.salt, s.vault.iterations);
      if (!(await checkKey(key, s.vault.check))) return false;
      const v = vaultOf(names.storeKey);
      v.key = key;
      for (const p of s.profiles) {
        if (!p.sealed) continue;
        try {
          const plain = await open(key, p.sealed);
          if (!v.plain.has(p.id)) v.plain.set(p.id, plain);
          if (v.plain.get(p.id) === plain) v.sealedFor.set(p.id, plain);
        } catch {}
      }
      await sealPending(); // keys saved while it was locked
      return true;
    },
    /** Forget the decrypted keys in this tab, and stop using the setup here. */
    lock() {
      const v = vaultOf(names.storeKey);
      v.key = null;
      v.plain.clear();
      v.sealedFor.clear();
      this.applyToTab(null);
    },
    /** Turn encryption off: the keys are saved in plain text again. Needs the passphrase. */
    async disableEncryption(passphrase) {
      if (!readRaw().vault) return true;
      if (!(await this.unlock(passphrase))) return false;
      const s = read();
      vaults.delete(names.storeKey);
      const { vault, ...rest } = s;
      persist(normalizeStore({ ...rest, profiles: s.profiles.map(({ sealed, locked, ...p }) => p) }));
      return true;
    },
  };
}

const empty = () => ({ version: VERSION, selectedId: "", updatedAt: "", profiles: [] });

function normalizeStore(raw) {
  if (!raw || typeof raw !== "object") return null;
  const profiles = (Array.isArray(raw.profiles) ? raw.profiles : []).map(normalizeProfile).filter(Boolean).slice(0, MAX_PROFILES);
  const selectedId = profiles.some((p) => p.id === raw.selectedId) ? String(raw.selectedId) : "";
  const out = { version: VERSION, selectedId, updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "", profiles };
  const v = raw.vault;
  if (v && typeof v.salt === "string" && Number.isInteger(v.iterations) && v.iterations > 0 && isSealed(v.check)) {
    out.vault = { v: 1, kdf: "PBKDF2-SHA-256", iterations: v.iterations, salt: v.salt, check: { iv: v.check.iv, ct: v.check.ct } };
  }
  return out;
}

/** @returns {Profile|null} */
export function normalizeProfile(raw) {
  if (!raw || typeof raw !== "object") return null;
  const key = String(raw.key || "").trim();
  const model = String(raw.model || "").trim();
  const router = String(raw.router || "").trim().replace(/\/+$/, "");
  if (!key && !model && !router) return null;
  const out = {
    id: String(raw.id || "").trim() || newId(),
    name: String(raw.name || guessName({ router, model })).trim().slice(0, 80) || "AI setup",
    key,
    model,
    router,
    runner: !!raw.runner,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
  };
  if (raw.provider) out.provider = String(raw.provider).slice(0, 40);
  // What the provider said about the key: its spending limit ("$5.00") and expiry (ISO).
  if (typeof raw.limit === "string" && raw.limit) out.limit = raw.limit.slice(0, 40);
  if (typeof raw.expiresAt === "string" && !Number.isNaN(Date.parse(raw.expiresAt))) out.expiresAt = raw.expiresAt;
  // How often the spending limit starts over, when the provider says.
  if (LIMIT_RESETS.includes(raw.limitReset)) out.limitReset = raw.limitReset;
  // The key, encrypted, when the visitor turned encryption on.
  if (isSealed(raw.sealed)) out.sealed = { iv: raw.sealed.iv, ct: raw.sealed.ct };
  return out;
}

const isSealed = (x) => !!x && typeof x.iv === "string" && typeof x.ct === "string";

/** How often a key's spending limit can start over. */
export const LIMIT_RESETS = ["daily", "weekly", "monthly"];

/** A readable default name from the address and model. */
export function guessName({ router = "", model = "" } = {}) {
  const hay = `${router} ${model}`.toLowerCase();
  if (/localhost|127\.0\.0\.1|\[::1\]|:11434|ollama/.test(hay)) return "Local model";
  if (/otari/.test(hay)) return "Otari";
  if (/openrouter/.test(hay)) return "OpenRouter";
  if (/anthropic/.test(hay)) return "Anthropic";
  if (/openai\.com/.test(hay)) return "OpenAI";
  try { return new URL(router).hostname || model || "AI setup"; } catch { return model || "AI setup"; }
}

/** The last 4 characters of a key, for display. Never show more. */
export function keyHint(key) {
  const k = String(key || "");
  return k.length > 8 ? `…${k.slice(-4)}` : k ? "…" : "";
}

function newId() {
  try { if (crypto?.randomUUID) return crypto.randomUUID(); } catch {}
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
