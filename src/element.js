// element.js - <connect-llm-provider>, "Choose your AI": sign in with an AI account over OAuth.
//
// After the Stitch screens: one tile per provider with its own Connect button, a notice
// for what a sign-in came to, the connected tile (model, limit, test, disconnect), and
// the setups saved in this browser.
//
// Builds its DOM with createElement only (no innerHTML), so it works under Trusted
// Types and a strict Content Security Policy. Its styles are a constructed stylesheet.
// A host page can add its own cards around the provider list with slot="before-providers"
// and slot="after-providers" (for example a disabled "Coming soon" option). The older names
// before-account and after-account still work. Next to sign-in providers, the paste-a-key
// providers and the visitor's own server (ownServer()) sit together under "Use my own
// model", closed until the visitor opens it or one of them is in use.

import { STRINGS, fill, messageFor } from "./strings.js";
import { sharedSheet, CSS } from "./styles.js";
import { createStore, keyHint, LIMIT_RESETS } from "./store.js";
import { defaultProviders, providerForKey } from "./providers.js";
import { checkModel, modelBusyUntil, modelWorks, nextModelReturn, onModelStatus } from "./models.js";
import { availability, connectWithEndpoint, connectWithKey, finishSignIn, hasPendingSignIn, isChatModel, keyOptionsFor, revokeKey, savedKeyFor, signInHost, startSignIn, testConnection } from "./connect.js";

const SVG = "http://www.w3.org/2000/svg";
const ICONS = {
  account: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm0 14.2a7.2 7.2 0 0 1-6-3.22c.03-1.99 4-3.08 6-3.08s5.97 1.09 6 3.08a7.2 7.2 0 0 1-6 3.22z",
  open: "M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z",
  error: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z",
  check: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z",
  lock: "M18 8h-1V6A5 5 0 0 0 7 6v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zm-6 9a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm3.1-9H8.9V6a3.1 3.1 0 0 1 6.2 0v2z",
  saved: "M19 18l2 1V3a2 2 0 0 0-2-2H8.99A2 2 0 0 0 7 3h10a2 2 0 0 1 2 2v13zM15 5H5a2 2 0 0 0-2 2v16l7-3 7 3V7a2 2 0 0 0-2-2z",
  info: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z",
  more: "M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z",
};

function icon(name) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ico");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
}

const hostOf = (url) => { try { return new URL(url).host; } catch { return url || ""; } };
const markOf = (p) => p.mark || (p.name.match(/[A-Z]/g) || [p.name[0] || "?"]).slice(0, 2).join("");
let uid = 0;



// Spec: Custom Elements (autonomous custom element)
export class ConnectLlmProviderElement extends HTMLElement {
  static get observedAttributes() { return ["site-name", "simple", "no-icons", "encryption", "hide-header", "hide-saved", "hide-footer", "own-open"]; }

  constructor() {
    super();
    // Spec: Shadow DOM (open shadow root keeps the page's CSS out)
    this._root = this.attachShadow({ mode: "open" });
    const sheet = sharedSheet();
    // Spec: Constructable stylesheets (no inline style, for a strict CSP)
    if (sheet) this._root.adoptedStyleSheets = [sheet];
    else this._root.append(h("style", { text: CSS })); // very old browsers only
    this._providers = defaultProviders();
    this._store = createStore();
    this._strings = STRINGS;
    this._id = `clp${++uid}`;
    this._busy = "";      // id of the provider whose sign-in is running
    this._signIn = null;
    this._notice = null;  // { tone: "ok"|"info"|"bad", title?, text, retry? }
    this._regions = {};
    this._keyOpts = {};   // limit / expiration the visitor picked, per provider
    this._reusing = false;
    this._test = null;
    this._models = {};
    this._prices = {};
    this._unchecked = {};
    this._limits = {};
    this._resets = {};   // how often each key's limit starts over, as the provider said
    this._confirmClear = false;
    this._tested = "";
    this._keys = {};     // what the visitor typed in each paste-a-key field (never saved until it works)
    this._endpoint = { address: "", key: "", model: "" }; // what the visitor typed for their own server
    this._ownOpen = null; // "Use my own model" opened or closed by the visitor; null follows the setup in use
  }

  /** The sign-in providers to offer (see providers.js). */
  get providers() { return this._providers; }
  set providers(v) { this._providers = Array.isArray(v) ? v : []; this._render(); }
  /** Where setups are kept (createStore()). */
  get store() { return this._store; }
  set store(v) { if (v) { this._store = v; this._test = null; this._render(); } }
  /** Overrides for any text in strings.js. */
  get strings() { return this._strings; }
  set strings(v) { this._strings = { ...STRINGS, ...(v || {}) }; this._render(); }

  connectedCallback() {
    // A model marked busy (429/503) leaves the model list until it comes back.
    this._onModelStatus = () => this._render();
    this._offModelStatus = onModelStatus(this._onModelStatus);
    globalThis.addEventListener?.("storage", this._onModelStatus); // other tabs
    this._render();
    // Finish a sign-in here if the host page did not do it at boot.
    if (hasPendingSignIn() && !this.hasAttribute("no-auto-finish")) {
      finishSignIn({ providers: this._providers, store: this._store }).then((r) => {
        if (!r) return;
        if (r.status !== "relayed") return this.showResult(r, { apply: true });
        // This is the sign-in window and the browser would not let it close itself.
        if (!r.closed) { this._notice = { tone: "ok", text: this.t("windowDone") }; this._render(); }
      });
    }
  }

  disconnectedCallback() {
    this._offModelStatus?.();
    globalThis.removeEventListener?.("storage", this._onModelStatus);
    clearTimeout(this._modelTimer);
  }

  attributeChangedCallback() { if (this.isConnected) this._render(); }

  t(key, vars) { return fill(this._strings[key] ?? STRINGS[key] ?? key, vars); }

  /**
   * Show what a sign-in came to, e.g. the result of finishSignIn() run at page boot.
   * A connected result applies the setup (llm-apply) unless `apply` is false, as when
   * the page already booted with it.
   * @param {import("./connect.js").SignInResult} result
   * @param {{apply?: boolean}} [opts]
   */
  showResult(result, { apply = true } = {}) {
    if (!result || result.status === "relayed") return;
    this._signIn = null;
    this._busy = "";
    const prov = this._provider(result.providerId);
    const name = prov?.name || result.providerId || "";
    this.dispatchEvent(new CustomEvent("llm-signin", { bubbles: true, composed: true, detail: { status: result.status, providerId: result.providerId, code: result.code, reused: !!result.reused } }));
    if (result.status === "connected") {
      this._notice = { tone: "ok", text: this.t(result.reused ? "noticeReused" : "noticeConnected", { name }) };
      this._test = null;
      this._render();
      this._runTest({ probe: true });
      if (apply) this._applied(result.profile);
      return;
    }
    const code = result.code || "unknown";
    this._notice = code === "cancelled"
      ? { tone: "info", text: this.t("noticeCancelled", { name }), retry: result.providerId }
      : { tone: "bad", title: this.t("failedTitle", { name }), text: messageFor(code, { name, site: this._site(prov), reason: result.reason || "no reason given" }, this._strings), retry: result.providerId };
    this._render();
    this._root.getElementById(`${this._id}-retry`)?.focus();
  }

  // ── state ───────────────────────────────────────────────────────────────────

  // simple: the fewest words. A saved key is used again behind a plain Connect, and the
  // notes about saved keys and Replace key are left out.
  _simple() { return this.hasAttribute("simple"); }

  _provider(id) { return this._providers.find((p) => p.id === id) || null; }
  _site(p) { return p ? p.site || signInHost(p, this._regions[p.id]) : ""; }

  _activeProfile() {
    const a = this._store.active();
    if (!a || !(a.key || a.router)) return null;
    return this._store.load().profiles.find((p) => p.router === a.router && p.key === a.key && p.model === a.model) || null;
  }
  _providerOf(profile) {
    if (!profile) return null;
    return this._provider(profile.provider) || providerForKey(this._providers, profile.key);
  }
  _connectedProfile() {
    const p = this._activeProfile();
    return p && this._providerOf(p) ? p : null;
  }

  _public(profile) {
    if (!profile) return null;
    const { key, ...rest } = profile;
    return { ...rest, hasKey: !!key, keyHint: keyHint(key) };
  }

  // A setup was chosen: tell the host. The key itself is never in an event.
  _applied(profile) {
    const ev = new CustomEvent("llm-apply", { bubbles: true, composed: true, cancelable: true, detail: { setup: this._public(profile) } });
    if (this.dispatchEvent(ev) && this.hasAttribute("reload")) location.reload();
  }

  // ── actions ─────────────────────────────────────────────────────────────────

  /**
   * Start the sign-in for one provider (its tile's Connect button). A key this browser
   * already holds for the provider is used again; `fresh` makes a new one.
   */
  _connect(id, { fresh = false } = {}) {
    const p = this._provider(id);
    if (!p || !availability(p).ok) return;
    if (p.kind === "key") return this._connectKey(p, { fresh });
    if (p.kind === "endpoint") return this._connectEndpoint(p);
    this._signIn?.cancel();
    this._notice = null;
    this._busy = p.id;
    const regionId = this._regions[p.id];
    this._reusing = !fresh && !!savedKeyFor(p, { store: this._store, regionId });
    this._signIn = startSignIn(p, {
      regionId,
      siteName: this.getAttribute("site-name") || "",
      store: this._store,
      reuse: !fresh,
      ...(this._keyOpts[p.id] || {}),
    });
    this._render();
    this._root.getElementById(`${this._id}-cancel`)?.focus();
    const handle = this._signIn;
    handle.done.then((r) => { if (this._signIn === handle) this.showResult(r); });
  }

  // The visitor's own server: check its address and model list, then save it.
  async _connectEndpoint(p) {
    this._notice = null;
    this._busy = p.id;
    this._render();
    const entry = { ...this._endpoint };
    const r = await connectWithEndpoint(p, entry, { store: this._store });
    this._busy = "";
    if (r.status === "connected") {
      this._endpoint = { address: "", key: "", model: "" };
      if (r.models?.length) this._models[r.profile.id] = r.models;
      return this.showResult(r);
    }
    const vars = { name: p.name, host: hostOf(String(entry.address || "").trim()), status: r.httpStatus ?? "" };
    this._notice = { tone: "bad", title: this.t("endpointFailedTitle", { name: p.name }), text: this.t(r.code, vars) };
    this.dispatchEvent(new CustomEvent("llm-signin", { bubbles: true, composed: true, detail: { status: "error", providerId: p.id, code: r.code, reused: false } }));
    this._render();
    this._root.getElementById(`${this._id}-ep-${r.code === "key_needed" || r.code === "key_refused" ? "key" : r.code === "model_needed" ? "model" : "address"}`)?.focus();
  }

  // A pasted key: check it against the provider, then save it. A saved one is used again.
  async _connectKey(p, { fresh = false } = {}) {
    const saved = fresh ? null : savedKeyFor(p, { store: this._store });
    if (saved) return this._use(saved);
    this._notice = null;
    this._busy = p.id;
    this._render();
    const r = await connectWithKey(p, this._keys[p.id], { store: this._store });
    this._busy = "";
    if (r.status === "connected") {
      delete this._keys[p.id];
      if (r.models?.length) this._models[r.profile.id] = r.models;
      return this.showResult(r);
    }
    const vars = { name: p.name, site: this._site(p), host: hostOf(p.router), status: r.httpStatus ?? "", prefix: p.keyPrefix || "" };
    this._notice = { tone: "bad", title: this.t("keyFailedTitle", { name: p.name }), text: this.t(`key_${r.code.replace(/^key_/, "")}`, vars) };
    this.dispatchEvent(new CustomEvent("llm-signin", { bubbles: true, composed: true, detail: { status: "error", providerId: p.id, code: r.code, reused: false } }));
    this._render();
    this._root.getElementById(`${this._id}-key-${p.id}`)?.focus();
  }

  _cancel() {
    const id = this._busy;
    this._signIn?.cancel();
    this._signIn = null;
    this._busy = "";
    this._render();
    this._root.getElementById(`${this._id}-go-${id}`)?.focus();
  }

  // Stop using the key here, but keep it saved: Connect then reuses it, with no new key.
  _disconnect() {
    const p = this._connectedProfile();
    if (p) {
      this._store.deselect();
      this.dispatchEvent(new CustomEvent("llm-disconnect", { bubbles: true, composed: true, detail: { id: p.id } }));
    }
    this._test = null;
    this._notice = null;
    this._render();
  }

  _use(profile) {
    this._store.select(profile.id);
    this._store.applyToTab(profile);
    this._test = null;
    this._notice = null;
    this._render();
    if (this._providerOf(profile)) this._runTest();
    this._applied(profile);
  }

  _setModel(model, { quiet = false } = {}) {
    const p = this._connectedProfile();
    if (!p || !model || model === p.model) return null;
    const next = this._store.upsert({ ...p, model }, { select: true });
    this._store.applyToTab(next);
    if (quiet) return next;
    this._test = null;
    this._render();
    this._applied(next);
    return next;
  }

  /**
   * Find out which models answer this key, so the list shows only those. Each check asks a
   * model for a few tokens. Models that answered in the last few hours, and busy ones, are
   * skipped, so a page load usually sends nothing. The model in use goes first, then the
   * provider's default, then free and cheap ones, until five work or ten were tried.
   * If the model in use doesn't answer, the panel moves to one that did.
   * `force` checks the model in use again; `more` looks for five more.
   */
  async _verify(p, prov, { force = false, more = false } = {}) {
    if (this._verifying) return this._verifying;
    const run = (async () => {
      const router = p.router;
      const prices = this._prices[p.id] || {};
      const free = (m) => /(^|\/)free$|:free$/.test(m) || prices[m] === 0;
      const rank = (m) => (m === p.model ? -3 : m === prov?.model ? -2 : free(m) ? -1 : 0);
      const order = [...new Set([p.model, prov?.model, ...(this._models[p.id] || [])])]
        .filter((m) => m && isChatModel(m) && !prov?.retiredModels?.includes(m))
        .sort((a, b) => rank(a) - rank(b) || (prices[a] ?? Infinity) - (prices[b] ?? Infinity));
      let working = order.filter((m) => modelWorks(router, m)).length;
      const want = (more ? working : 0) + 5;
      const statuses = [];
      let checks = 0;
      for (const m of order) {
        if (working >= want || checks >= 10) break;
        if (!(force && m === p.model) && (modelWorks(router, m) || modelBusyUntil(router, m))) continue;
        checks++;
        const r = await checkModel({ ...p, model: m }, { providers: this._providers });
        if (this._connectedProfile()?.id !== p.id) return null;
        // The model list already answered, so the server is reachable: a test message that
        // times out or drops is about that model, and the next one is tried.
        if (r.reason) { statuses.push(r.reason); this._render(); continue; }
        if (r.status === 401 || r.status === 403) return { state: "bad", text: this.t("testRefused", { name: prov?.name || p.name, status: r.status }) };
        statuses.push(r.status);
        if (r.ok) working++;
        this._render();
      }
      this._unchecked[p.id] = order.some((m) => !modelWorks(router, m) && !modelBusyUntil(router, m));
      const cur = this._connectedProfile();
      if (!modelWorks(router, cur.model)) {
        const to = order.find((m) => modelWorks(router, m));
        if (to) {
          const next = this._setModel(to, { quiet: true });
          if (next) this._applied(next);
          return { state: "ok", notice: true, text: this.t("modelSwitched", { from: cur.model, to }) };
        }
        if (statuses.length && statuses.every((st) => st === 402)) return { state: "bad", text: this.t("modelNoCredit", { name: prov?.name || p.name }) };
        if (statuses.length && statuses.every((st) => typeof st === "string")) return { state: "bad", text: this.t("modelNoReply", { host: hostOf(router), name: prov?.name || p.name, model: cur.model }) };
        return { state: "bad", text: this.t("modelNoneUsable", { model: cur.model }) };
      }
      return { state: "ok", text: force ? this.t("testOkModel", { model: cur.model }) : this.t("testOk") };
    })();
    this._verifying = run;
    try { return await run; } finally { this._verifying = null; }
  }

  /**
   * Test the key (the provider's model list), and with `probe` the model too: one request
   * of a single token. A model that can't answer right now (429, 503, 402, 404) is marked
   * busy, and the panel switches to the provider's default, or another listed model.
   */
  async _moreModels() {
    const p = this._connectedProfile();
    if (!p) return;
    const r = await this._verify(p, this._providerOf(p), { more: true });
    if (r && (r.state === "bad" || r.notice)) this._test = r;
    this._render();
  }

  async _runTest({ probe = false } = {}) {
    let p = this._connectedProfile();
    if (!p) return;
    const prov = this._providerOf(p);
    // A key saved with a default the provider no longer uses moves to the current one.
    // So does one that can't chat at all, such as a picture model picked earlier.
    if ((prov?.retiredModels?.includes(p.model) || !isChatModel(p.model)) && prov?.model && prov.model !== p.model) p = this._setModel(prov.model, { quiet: true }) || p;
    this._tested = p.id;
    this._test = { state: "busy", text: this.t("testing") };
    this._paintTest();
    const r = await testConnection(p.router, p.key, { headers: prov?.headers });
    if (this._connectedProfile()?.id !== p.id) return;
    if (prov?.describeKey && !(p.id in this._limits)) {
      this._limits[p.id] = null;
      prov.describeKey({ key: p.key, router: p.router, fetch: globalThis.fetch.bind(globalThis) }).then((d) => {
        if (d?.limit) { this._limits[p.id] = d.limit; this._resets[p.id] = d.limitReset; this._render(); }
      }).catch(() => {});
    }

    if (r.ok) {
      this._test = { state: "ok", text: this.t("testOk") };
      if (r.models.length) this._models[p.id] = r.models;
      if (r.prices) this._prices[p.id] = r.prices;
      this._render();
      const result = await this._verify(p, prov, { force: probe });
      if (!result) return;
      this._test = result;
      this._render();
    } else {
      const vars = { name: prov?.name || p.name, status: r.status, host: hostOf(p.router) };
      this._test = { state: "bad", text: this.t(r.reason === "refused" ? "testRefused" : r.reason === "http" ? "testHttp" : r.reason === "timeout" ? "testTimeout" : "testUnreachable", vars) };
    }
    this._render();
  }

  _paintTest() {
    const box = this._root.getElementById(`${this._id}-result`);
    const btn = this._root.getElementById(`${this._id}-test`);
    if (!box) return;
    const t = this._test;
    // In the simple panel only what the visitor can act on shows: a failure, or a model switch.
    const show = t && (!this._simple() || t.state === "bad" || t.notice);
    box.hidden = !show;
    if (show) {
      box.dataset.state = t.state;
      box.replaceChildren(t.state === "ok" ? icon("check") : t.state === "bad" ? icon("error") : h("span", { class: "spin", "aria-hidden": "true" }), h("span", { text: t.text }));
    }
    if (btn) { btn.disabled = t?.state === "busy"; btn.textContent = t?.state === "busy" ? this.t("testing") : this.t("test"); }
  }

  // ── rendering ───────────────────────────────────────────────────────────────

  // The provider's own website icon, loaded from its site, or its initials when it has none,
  // the icon can't load, or the page sets no-icons. No referrer is sent with the request.
  _mark(p) {
    const initials = () => h("span", { class: "mark", "aria-hidden": "true", text: markOf(p) });
    if (!p.icon || this.hasAttribute("no-icons") || this._iconFailed?.has(p.icon)) return initials();
    const img = h("img", { src: p.icon, alt: "", width: "24", height: "24", decoding: "async", referrerpolicy: "no-referrer" });
    const box = h("span", { class: "mark icon", "aria-hidden": "true" }, img);
    img.addEventListener("error", () => {
      (this._iconFailed ||= new Set()).add(p.icon);
      box.replaceWith(initials());
    }, { once: true });
    return box;
  }

  _render() {
    if (!this.isConnected) return;
    const focused = this._root.activeElement?.id;
    const on = this._connectedProfile();
    if (on && this._tested !== on.id && !this._test) queueMicrotask(() => this._runTest());
    // Paste-a-key providers and the visitor's own server go under "Use my own model" when
    // the panel also offers a sign-in. With no sign-in to offer, they make the list.
    const own = this._providers.filter((p) => p.kind === "key" || p.kind === "endpoint");
    const main = this._providers.filter((p) => !own.includes(p));
    const grouped = main.length > 0 && own.length > 0;
    // Spec: CSS Shadow Parts (every part name the page can style with ::part())
    const panel = h("div", { class: "panel", part: "panel" },
      this.hasAttribute("hide-header") ? null : this._head(),
      this._noticeBox(),
      h("slot", { name: "before-providers" }),
      h("slot", { name: "before-account" }),
      h("ul", { class: "tiles", "aria-label": this.t("providersLabel") }, (grouped ? main : this._providers).map((p) => this._tile(p))),
      h("slot", { name: "after-account" }),
      grouped ? this._ownSection(own) : null,
      h("slot", { name: "after-providers" }),
      // simple leaves out the saved list too: Connect still uses a saved key.
      this.hasAttribute("hide-saved") || this._simple() ? null : this._saved(),
      this.hasAttribute("hide-footer") ? null : h("footer", { class: "foot", part: "footer" }, h("p", { text: this.t("privacy") })));
    this._root.replaceChildren(...[...this._root.childNodes].filter((n) => n.nodeName === "STYLE"), panel);
    this._paintTest();
    if (focused) this._root.getElementById(focused)?.focus();
  }

  _noticeBox() {
    const n = this._notice;
    if (!n) return null;
    const retry = n.retry && this._provider(n.retry);
    return h("div", { class: "notice", part: "notice", "data-tone": n.tone, role: n.tone === "bad" ? "alert" : "status", "aria-live": "polite" },
      h("div", { class: "msg" }, icon(n.tone === "ok" ? "check" : n.tone === "bad" ? "error" : "info"),
        h("span", {}, n.title ? h("b", { text: n.title }) : null, n.text,
          n.link ? [" ", h("a", { href: n.link.href, target: "_blank", rel: "noopener noreferrer", text: `${n.link.text} ↗` })] : null)),
      retry && retry.kind !== "key" ? h("button", { type: "button", class: "retry", id: `${this._id}-retry`, disabled: !availability(retry).ok, text: this.t("tryAgain"), onclick: () => this._connect(retry.id) }) : null);
  }

  _head() {
    return h("header", { class: "head", part: "header" },
      h("h2", { text: this.t("title") }),
      h("p", { class: "sub", text: this.t(this._providers.some((p) => p.kind === "key" || p.kind === "endpoint") ? "subtitleWithKeys" : "subtitle") }),
      this._status());
  }

  // "Connecting to {name}…" with the name in bold.
  _withName(key, name) {
    const [before, after = ""] = (this._strings[key] ?? STRINGS[key]).split("{name}");
    return [before, h("b", { text: name }), after];
  }

  _status() {
    const line = (state, ...kids) => h("div", { class: "status", part: "status", role: "status", "aria-live": "polite", "data-state": state }, ...kids);
    const row = (...kids) => h("div", { class: "r" }, h("span", { class: "dot", "aria-hidden": "true" }), h("span", {}, ...kids));
    if (this._busy) return line("busy", row(...this._withName("statusConnecting", this._provider(this._busy)?.name || "")));
    const p = this._activeProfile();
    if (!p) return line("none", row(h("b", { text: this.t("statusNone") })));
    const prov = this._providerOf(p);
    const bits = [p.model ? h("span", { class: "mono", text: p.model }) : null,
      h("span", {}, p.key ? [`${this.t("keyWord")} `, h("span", { class: "mono", text: keyHint(p.key) })] : this.t("noKey")),
      h("span", {}, `${this.t("goesTo")} `, h("span", { class: "mono", text: hostOf(p.router) }))].filter(Boolean);
    return line("on",
      row(`${this.t("statusInUse")} `, h("b", { text: prov?.name || p.name }), ...bits.flatMap((b) => [" · ", b])),
      prov?.manageUrl ? h("a", { href: prov.manageUrl, target: "_blank", rel: "noopener noreferrer" }, `${this.t("manageKey", { name: prov.name })} ↗`) : null);
  }

  // "Use my own model": the paste-a-key providers and the visitor's own server, behind a
  // Show button. It opens by itself while one of them is in use, or with own-open.
  _ownSection(own) {
    const conn = this._connectedProfile();
    const inUse = !!conn && own.some((p) => p.id === this._providerOf(conn)?.id);
    const open = this._ownOpen ?? (inUse || this.hasAttribute("own-open"));
    const keys = own.filter((p) => p.kind === "key").map((p) => p.name);
    const server = own.some((p) => p.kind === "endpoint");
    const names = keys.length > 3 ? this.t("ownAndOthers", { names: keys.slice(0, 3).join(", ") }) : keys.join(", ");
    const desc = keys.length && server ? this.t("ownDescBoth", { names }) : keys.length ? this.t("ownDescKeys", { names }) : this.t("ownDescServer");
    const headId = `${this._id}-own-h`;
    const listId = `${this._id}-own`;
    return h("section", { class: `own${open ? " open" : ""}`, part: "own-model", "aria-labelledby": headId },
      h("div", { class: "own-head" },
        h("div", { class: "own-t" },
          h("h3", { id: headId, text: this.t("ownTitle") }),
          h("p", { class: "note", text: desc })),
        h("button", { type: "button", class: "own-toggle", id: `${this._id}-own-toggle`, "aria-expanded": open ? "true" : "false", "aria-controls": listId,
          text: this.t(open ? "ownHide" : "ownShow"), onclick: () => { this._ownOpen = !open; this._render(); } })),
      h("ul", { class: "tiles", id: listId, "aria-label": this.t("ownLabel"), hidden: !open }, open ? own.map((p) => this._tile(p)) : []));
  }

  _tile(p) {
    const conn = this._connectedProfile();
    const on = !!conn && this._providerOf(conn)?.id === p.id;
    const busy = this._busy === p.id;
    const av = availability(p);
    const isKey = p.kind === "key";
    const isEndpoint = p.kind === "endpoint";
    const goId = `${this._id}-go-${p.id}`;
    const found = on || isEndpoint ? null : savedKeyFor(p, { store: this._store, regionId: this._regions[p.id] || p.regions?.[0]?.id });
    // An expired key can't be used again: Connect makes a new one.
    const expired = !!found?.expiresAt && Date.parse(found.expiresAt) <= Date.now();
    const saved = expired ? null : found;
    // A provider's own words can be translated too: strings["otari.by"], ["otari.fact"], ["region.eu"].
    const by = this._strings[`${p.id}.by`] ?? p.by;
    const pf = this._simple() ? "" : this._strings[`${p.id}.fact`] ?? p.fact;
    const fact = [pf ? `${pf.replace(/[.。]$/, "")}${/[\u3000-\u9fff]/.test(pf) ? "。" : "."}` : "", p.kind === "popup" ? this.t("opensWindow") : ""].filter(Boolean).join(" ");
    const why = av.ok ? "" : this.t(av.reason === "server_only" ? "unavailableServer" : av.reason === "framed" ? "unavailableFramed" : av.reason === "insecure" ? "unavailableInsecure" : "unavailablePopup", { name: p.name });

    let go = null;
    if (busy) {
      go = h("button", { type: "button", class: "primary go", part: "connect-button", id: goId, "aria-busy": "true", disabled: true },
        h("span", { class: "spin", "aria-hidden": "true" }), h("span", { text: this.t(isEndpoint ? "checkingServer" : isKey ? "checkingKey" : "connecting") }));
    } else if (on) {
      go = isKey || isEndpoint || this._simple() ? null : h("button", { type: "button", class: "go", part: "connect-button", id: goId, disabled: !av.ok || !!this._busy,
        "aria-label": this.t("newKeyTo", { name: p.name }), text: this.t("newKey"), onclick: () => this._connect(p.id, { fresh: true }) });
    } else {
      go = h("button", { type: "button", class: "primary go", part: "connect-button", id: goId, disabled: !av.ok || !!this._busy,
        "aria-label": this.t(saved && !this._simple() ? "useSavedTo" : isKey ? "saveKeyTo" : "connectTo", { name: p.name }),
        text: this.t(saved && !this._simple() ? "useSaved" : isKey ? "saveKey" : "connect"), onclick: () => this._connect(p.id) });
    }

    let regions = null;
    if (p.regions?.length > 1) {
      const current = this._regions[p.id] || p.regions[0].id;
      regions = h("div", { class: "regions", role: "group", "aria-label": this.t("regionLabel", { name: p.name }) },
        p.regions.map((r) => h("button", { type: "button", id: `${this._id}-r-${p.id}-${r.id}`, "aria-pressed": r.id === current ? "true" : "false", disabled: busy,
          text: this._strings[`region.${r.id}`] ?? r.label, onclick: () => { this._regions[p.id] = r.id; this._render(); } })));
    }
    return h("li", { class: `tile${on ? " on" : ""}${busy ? " busy" : ""}${av.ok ? "" : " off"}`, part: "provider-tile", "data-provider": p.id },
      h("div", { class: "r1" },
        h("div", { class: "who" }, this._mark(p),
          h("div", { class: "nm" },
            h("h3", { class: "n" }, h("span", { text: p.name }), on ? h("span", { class: "badge ok", text: this.t("connected") }) : null),
            by ? h("p", { class: "by", text: by }) : null,
            fact ? h("p", { class: "fact", text: fact }) : null)),
        av.ok ? null : h("span", { class: "badge neutral", text: this.t("unavailable") })),
      why ? h("p", { class: "why", text: why }) : null,
      on ? null : regions,
      expired && !busy ? h("p", { class: "note", text: this.t("savedExpired", { name: p.name }) }) : null,
      // simple shows no encryption form, so it says nothing about a locked key either.
      !saved && !on && !busy && !this._simple() && this._store.load().profiles.some((x) => x.locked && x.provider === p.id) ? h("p", { class: "note", text: this.t("savedLocked", { name: p.name }) }) : null,
      saved && !busy && !this._simple() ? h("p", { class: "note", text: this.t(isKey ? "savedPastedHere" : "savedKeyHere", { name: p.name, hint: keyHint(saved.key) }) }) : null,
      saved && !busy && !this._simple() ? h("button", { type: "button", class: "link", id: `${this._id}-new-${p.id}`, disabled: !av.ok || !!this._busy,
        "aria-label": this.t(isKey ? "otherKeyTo" : "newKeyTo", { name: p.name }), text: this.t(isKey ? "otherKey" : "newKey"),
        onclick: () => (isKey ? this._forgetForPaste(saved) : this._connect(p.id, { fresh: true })) }) : null,
      on || busy || saved || !av.ok ? null : isKey ? this._keyField(p) : isEndpoint ? this._endpointField(p) : this._limitsFor(p),
      busy && !isKey && !isEndpoint ? this._waiting(p) : null,
      on && !busy ? this._details(conn, p) : null,
      go);
  }

  // A pasted key: where to make one, and the field to paste it in.
  _keyField(p) {
    const id = `${this._id}-key-${p.id}`;
    return h("div", { class: "keybox", part: "key-field" },
      h("label", { class: "field", for: id }, this.t("keyField", { name: p.name }),
        h("input", { id, class: "key", type: "password", autocomplete: "off", spellcheck: "false", autocapitalize: "off",
          placeholder: p.keyPrefix ? `${p.keyPrefix}…` : "", value: this._keys[p.id] || "",
          oninput: (e) => { this._keys[p.id] = e.target.value; },
          onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); this._connect(p.id); } } })),
      h("p", { class: "note" }, `${this.t("keyMake", { name: p.name })} `,
        h("a", { href: p.keyUrl, target: "_blank", rel: "noopener noreferrer", text: `${this._site(p)} ↗` })),
      h("p", { class: "note", text: this.t(p.relayed ? "keyRelayed" : "keyNote", { name: p.name, host: hostOf(p.router) }) }));
  }

  // The visitor's own server: its address, a key if it needs one, and a model.
  _endpointField(p) {
    const f = this._endpoint;
    const id = (n) => `${this._id}-ep-${n}`;
    const enter = (e) => { if (e.key === "Enter") { e.preventDefault(); this._connect(p.id); } };
    const input = (name, attrs) => h("input", { id: id(name), class: "key", autocomplete: "off", spellcheck: "false", autocapitalize: "off",
      value: f[name] || "", oninput: (e) => { f[name] = e.target.value; }, onkeydown: enter, ...attrs });
    const label = (name, text, opt) => h("label", { class: "field", for: id(name) },
      h("span", {}, text, opt ? [" ", h("span", { class: "opt", text: opt })] : null));
    const address = label("address", this.t("endpointAddress"));
    address.append(input("address", { type: "url", inputmode: "url", placeholder: p.placeholder || "" }));
    const key = label("key", this.t("endpointKey"), this.t("endpointKeyOptional"));
    key.append(input("key", { type: "password" }));
    const model = label("model", this.t("endpointModel"), this.t("endpointModelOptional"));
    model.append(input("model", { type: "text", placeholder: p.model || "" }));
    return h("div", { class: "keybox", part: "endpoint-fields" }, address, key, model,
      h("p", { class: "note", text: this.t("endpointNote") }));
  }

  // "Use another key" on a paste tile: forget the saved one so the field shows again.
  _forgetForPaste(saved) {
    this._store.remove(saved.id);
    this._render();
    this._root.getElementById(`${this._id}-key-${saved.provider}`)?.focus();
  }

  // The spending limit and expiry to suggest for a new key, where the provider takes them.
  _limitsFor(p) {
    const caps = p.keyOptions;
    if (!caps) return p.kind === "popup" ? h("p", { class: "note", text: this.t("keyLimitsProvider", { name: p.name }) }) : null;
    const picked = this._keyOpts[p.id] || {};
    const current = keyOptionsFor(p, picked);
    const set = (field, value) => { this._keyOpts[p.id] = { ...this._keyOpts[p.id], [field]: value }; };
    const limId = `${this._id}-limit-${p.id}`;
    const expId = `${this._id}-expiry-${p.id}`;
    const resId = `${this._id}-reset-${p.id}`;
    const choices = caps.expiration?.choices || ["1-hour", "1-day", "7-days", "30-days", "90-days", "180-days", "1-year", "never"];
    const expValue = "expiration" in picked ? picked.expiration || "" : current.expiration || "";
    const reset = caps.limitReset && caps.limit ? h("label", { class: "field", for: resId }, this.t("keyLimitReset"),
      h("span", { class: "sel" },
        this._resetSelect(resId, caps.limitReset.choices || LIMIT_RESETS, "limitReset" in picked ? picked.limitReset || "" : current.limitReset || "", (v) => { set("limitReset", v || null); this._render(); }),
        icon("more"))) : null;
    const expiry = caps.expiration ? h("label", { class: "field", for: expId }, this.t("keyExpiry"),
      h("span", { class: "sel" },
        this._expirySelect(expId, choices, expValue, (v) => { set("expiration", v || null); this._render(); }),
        icon("more"))) : null;
    return h("fieldset", { class: "limits", part: "limit-fields" },
      h("legend", { text: this.t("keyLimitsTitle") }),
      caps.limit ? h("label", { class: "field", for: limId }, caps.limit.unit && caps.limit.unit !== "USD" ? this.t("keyLimitIn", { unit: caps.limit.unit }) : this.t("keyLimit"),
        h("input", { id: limId, class: "num", type: "number", min: "0", step: "0.01", ...(caps.limit.max ? { max: String(caps.limit.max) } : {}), inputmode: "decimal", placeholder: this.t("keyLimitNone"),
          value: "limit" in picked ? picked.limit ?? "" : current.limit || "", oninput: (e) => set("limit", e.target.value) })) : null,
      reset || expiry ? h("div", { class: `grid${reset && expiry ? " two" : ""}` }, reset, expiry) : null,
      h("p", { class: "note", text: this.t("keyLimitsNote", { site: this._site(p) }) }));
  }

  _resetSelect(id, choices, value, onPick) {
    const sel = h("select", { id, onchange: (e) => onPick(e.target.value) },
      h("option", { value: "", text: this.t("reset.none") }),
      choices.map((c) => h("option", { value: c, text: this.t(`reset.${c}`) })));
    sel.value = value;
    return sel;
  }

  _expirySelect(id, choices, value, onPick) {
    const sel = h("select", { id, onchange: (e) => onPick(e.target.value) },
      h("option", { value: "", text: this.t("expiry.default") }),
      choices.map((c) => h("option", { value: c, text: this._strings[`expiry.${c}`] ?? STRINGS[`expiry.${c}`] ?? c })));
    sel.value = value;
    return sel;
  }

  _waiting(p) {
    const cancel = h("button", { type: "button", id: `${this._id}-cancel`, text: this.t("cancel"), onclick: () => this._cancel() });
    if (this._reusing) {
      return h("div", { class: "wait", role: "status", "aria-live": "polite" },
        h("p", { text: this.t("checkingSaved", { name: p.name }) }), h("div", { class: "row" }, cancel));
    }
    return h("div", { class: "wait", role: "status", "aria-live": "polite" },
      h("p", { text: this.t("waitingText", { site: this._site(p) }) }),
      h("div", { class: "row" },
        h("button", { type: "button", id: `${this._id}-again`, onclick: () => this._signIn?.reopen() }, h("span", { text: this.t("openAgain") }), icon("open")),
        cancel));
  }

  _details(p, prov) {
    // Models that answered 429 or 503 are left out until their wait is over; the one in use
    // stays, marked, so the visitor sees why it fails.
    const busyUntil = modelBusyUntil(p.router, p.model);
    // Only models that answered this key are listed (and the one in use).
    const models = [...new Set([p.model, ...(this._models[p.id] || [])].filter(Boolean))]
      .filter((m) => m === p.model || (modelWorks(p.router, m) && !modelBusyUntil(p.router, m))).sort();
    const next = nextModelReturn();
    clearTimeout(this._modelTimer);
    if (next) this._modelTimer = setTimeout(() => this._render(), Math.min(next - Date.now() + 500, 2 ** 31 - 1));
    const limit = this._limits[p.id] || p.limit;
    const reset = this._resets[p.id] || p.limitReset;
    const selId = `${this._id}-model`;
    const expires = p.expiresAt && !this._simple() ? new Date(p.expiresAt) : null;
    return h("div", { class: "more", part: "connected-details" },
      limit || expires ? h("p", { class: "lim" },
        limit ? [`${this.t("limit")} `, limit, reset ? ` ${this.t("limitResets", { period: this.t(`reset.${reset}`) })}` : null] : null,
        limit && expires ? " · " : null,
        expires ? this.t("expiresOn", { date: expires.toLocaleDateString() }) : null) : null,
      h("label", { class: "field", for: selId }, this.t("model"),
        h("span", { class: "sel" },
          h("select", { id: selId, onchange: (e) => this._setModel(e.target.value) }, models.map((m) => h("option", { value: m, text: m === p.model && busyUntil ? `${m} ${this.t("modelBusyTag")}` : m, selected: m === p.model }))),
          icon("more"))),
      this._verifying && !this._simple() ? h("p", { class: "note", text: this.t("checkingModels") }) : null,
      !this._verifying && this._unchecked[p.id] && !this._simple()
        ? h("button", { type: "button", class: "link", id: `${this._id}-more-models`, text: this.t("moreModels"), onclick: () => this._moreModels() }) : null,
      busyUntil ? h("p", { class: "why", role: "status", text: this.t("modelBusy", { model: p.model, name: prov?.name || p.name, minutes: Math.max(1, Math.ceil((busyUntil - Date.now()) / 60000)) }) }) : null,
      h("div", { class: "row" },
        this._simple() ? null : h("button", { type: "button", id: `${this._id}-test`, text: this.t("test"), onclick: () => this._runTest({ probe: true }) }),
        h("button", { type: "button", class: "danger", id: `${this._id}-disconnect`, text: this.t("disconnect"), onclick: () => this._disconnect() })),
      h("p", { class: "result", id: `${this._id}-result`, role: "status", "aria-live": "polite", hidden: true }),
      this._simple() ? null : h("p", { class: "note", text: this.t("disconnectNote") }));
  }

  // Removing a key here also deletes it at the provider where the provider lets a key
  // revoke itself (Otari, NanoGPT). Elsewhere it can only be deleted in the visitor's
  // account, so the notice links there.
  async _removedNotice(items) {
    const canRevoke = items.filter((i) => i.prov?.revokeKey);
    const cannot = items.filter((i) => !i.prov?.revokeKey);
    const one = items.length === 1 ? items[0] : null;
    const name = one ? one.prov?.name || one.profile.name : "";
    const manual = cannot.find((i) => i.prov?.manageUrl);
    const show = (tone, text, link) => { this._notice = { tone, text, ...(link ? { link } : {}) }; this._render(); };
    const linkFor = (i) => (i?.prov?.manageUrl ? { href: i.prov.manageUrl, text: this.t("deleteThere", { site: this._site(i.prov) || hostOf(i.prov.manageUrl) }) } : null);
    if (canRevoke.length) show("info", one ? this.t("removingRevoke", { name }) : this.t("removedAllRevoking"));
    else if (one) return show("info", this.t(manual ? "removedManual" : "removedHere", { name }), linkFor(manual));
    else return show("info", this.t(manual ? "removedAllManual" : "removedAll"), linkFor(manual));
    const results = await Promise.all(canRevoke.map((i) => revokeKey(i.prov, i.profile)));
    const failed = canRevoke.filter((_, k) => !results[k]);
    if (one) {
      return failed.length
        ? show("bad", this.t("revokeFailed", { name }), linkFor(one))
        : show("ok", this.t("removedRevoked", { name }));
    }
    const left = failed[0] || manual;
    show(failed.length ? "bad" : "info", this.t(failed.length ? "removedAllSomeFailed" : left ? "removedAllManual" : "removedAllRevoked"), linkFor(left));
  }

  _saved() {
    const { profiles } = this._store.load();
    const active = this._activeProfile();
    const titleId = `${this._id}-saved`;
    const list = h("ul", {}, profiles.map((p) => {
      const on = !!active && active.id === p.id;
      const prov = this._providerOf(p);
      const limit = this._limits[p.id];
      const where = [p.model, prov?.site || hostOf(p.router), p.key ? `${this.t("keyWord")} ${keyHint(p.key)}` : this.t("noKey"), limit ? this.t("savedLimit", { limit }) : ""].filter(Boolean).join(" · ");
      return h("li", { class: `item${on ? " on" : ""}` },
        h("div", { class: "top" }, h("span", { class: "n", text: p.name }), on ? h("span", { class: "badge accent", text: this.t("savedInUse") }) : null),
        h("div", { class: "s", text: where }),
        h("div", { class: "row" },
          h("button", { type: "button", disabled: on, "aria-label": this.t("savedUseLabel", { name: p.name }), text: this.t("savedUse"), onclick: () => this._use(p) }),
          h("button", { type: "button", class: "danger-outline", "aria-label": this.t("savedRemoveLabel", { name: p.name }), text: this.t("savedRemove"),
            onclick: () => {
              this._store.remove(p.id);
              if (on) this._test = null;
              this._removedNotice([{ profile: p, prov }]);
              this.dispatchEvent(new CustomEvent("llm-remove", { bubbles: true, composed: true, detail: { id: p.id, wasActive: on } }));
            } })));
    }));
    const forget = !profiles.length ? null : this._confirmClear
      ? h("div", { class: "confirm", role: "group", "aria-labelledby": `${this._id}-clear-q` },
        h("p", { id: `${this._id}-clear-q`, text: this.t("clearConfirm") }),
        h("div", { class: "row" },
          h("button", { type: "button", class: "danger", id: `${this._id}-clear-yes`, text: this.t("clearYes"),
            onclick: () => {
              const all = this._store.load().profiles.map((profile) => ({ profile, prov: this._providerOf(profile) }));
              this._confirmClear = false;
              this._store.clear();
              this._test = null;
              this._removedNotice(all);
              this.dispatchEvent(new CustomEvent("llm-remove", { bubbles: true, composed: true, detail: { id: "*", wasActive: true } }));
            } }),
          h("button", { type: "button", text: this.t("clearNo"), onclick: () => { this._confirmClear = false; this._render(); this._root.getElementById(`${this._id}-clear`)?.focus(); } })))
      : h("button", { type: "button", class: "danger-outline", id: `${this._id}-clear`, text: this.t("forgetAll"),
        onclick: () => { this._confirmClear = true; this._render(); this._root.getElementById(`${this._id}-clear-yes`)?.focus(); } });
    return h("section", { class: "saved", part: "saved-list", "aria-labelledby": titleId },
      h("h3", { id: titleId, text: this.t("savedTitle") }),
      this._vaultBox(profiles),
      profiles.length ? list : h("p", { class: "empty", text: this.t("savedEmpty") }), forget);
  }

  // Encrypted saved keys, when the site offers them (the encryption attribute): turn it on
  // with a passphrase, unlock on each visit, lock, or turn it off.
  _vaultBox(profiles) {
    const state = this._store.encryption?.() || "off";
    if (!this.hasAttribute("encryption") && state === "off") return null;
    const id = (x) => `${this._id}-vault-${x}`;
    const pass = (name, label, auto) => h("label", { class: "field", for: id(name) }, label,
      h("input", { id: id(name), class: "key", type: "password", autocomplete: auto, spellcheck: "false" }));
    const val = (name) => this._root.getElementById(id(name))?.value || "";
    const busy = this._vaultBusy;
    const run = async (fn) => {
      this._vaultBusy = true;
      this._vaultError = "";
      this._render();
      try { await fn(); } catch (e) { this._vaultError = e.message || String(e); }
      this._vaultBusy = false;
      this._render();
    };
    const err = this._vaultError ? h("p", { class: "why", role: "alert", text: this._vaultError }) : null;
    const form = (kids, onsubmit) => h("form", { class: "keybox", part: "vault", onsubmit: (e) => { e.preventDefault(); onsubmit(); } }, ...kids);

    if (state === "locked") {
      return form([
        h("p", { class: "note", text: this.t("vaultLocked") }),
        pass("unlock", this.t("vaultPassphrase"), "current-password"), err,
        h("button", { type: "submit", class: "primary", id: id("unlock-go"), disabled: busy, text: this.t(busy ? "vaultWorking" : "vaultUnlock") }),
      ], () => { const pw = val("unlock"); return run(async () => {
        if (!(await this._store.unlock(pw))) throw new Error(this.t("vaultWrong"));
        const sel = this._store.selected();
        if (sel?.key) this._store.applyToTab(sel);
        this._test = null;
        this.dispatchEvent(new CustomEvent("llm-unlock", { bubbles: true, composed: true }));
      }); });
    }
    if (state === "unlocked") {
      if (this._vaultMode === "off") {
        return form([
          h("p", { class: "note", text: this.t("vaultOffNote") }),
          pass("off", this.t("vaultPassphrase"), "current-password"), err,
          h("div", { class: "row" },
            h("button", { type: "submit", class: "danger-outline", id: id("off-go"), disabled: busy, text: this.t(busy ? "vaultWorking" : "vaultTurnOff") }),
            h("button", { type: "button", text: this.t("cancel"), onclick: () => { this._vaultMode = ""; this._vaultError = ""; this._render(); } })),
        ], () => { const pw = val("off"); return run(async () => {
          if (!(await this._store.disableEncryption(pw))) throw new Error(this.t("vaultWrong"));
          this._vaultMode = "";
        }); });
      }
      return h("div", { class: "keybox", part: "vault" },
        h("p", { class: "note", text: this.t("vaultOn") }),
        h("div", { class: "row" },
          h("button", { type: "button", id: id("lock"), text: this.t("vaultLock"), onclick: () => { this._store.lock(); this._test = null; this._notice = null; this._render(); } }),
          h("button", { type: "button", class: "link", id: id("off"), text: this.t("vaultStop"), onclick: () => { this._vaultMode = "off"; this._render(); this._root.getElementById(id("off"))?.focus(); } })));
    }
    if (this._vaultMode !== "on") {
      return h("button", { type: "button", class: "link", id: id("start"), text: this.t("vaultStart"),
        onclick: () => { this._vaultMode = "on"; this._render(); this._root.getElementById(id("new"))?.focus(); } });
    }
    return form([
      h("p", { class: "note", text: this.t("vaultStartNote") }),
      pass("new", this.t("vaultNew"), "new-password"),
      pass("again", this.t("vaultAgain"), "new-password"), err,
      h("div", { class: "row" },
        h("button", { type: "submit", class: "primary", id: id("on-go"), disabled: busy, text: this.t(busy ? "vaultWorking" : "vaultTurnOn") }),
        h("button", { type: "button", text: this.t("cancel"), onclick: () => { this._vaultMode = ""; this._vaultError = ""; this._render(); } })),
    ], () => { const a = val("new"); const b = val("again"); return run(async () => {
      if (a.length < 8) throw new Error(this.t("vaultShort"));
      if (a !== b) throw new Error(this.t("vaultMismatch"));
      await this._store.enableEncryption(a, this._vaultOptions || {});
      this._vaultMode = "";
    }); });
  }
}

/** Register <connect-llm-provider> (or another tag name). Safe to call twice. */
export function defineConnectLlmProvider(tag = "connect-llm-provider") {
  // Spec: Custom Elements (customElements.define)
  if (!customElements.get(tag)) customElements.define(tag, class extends ConnectLlmProviderElement {});
  return customElements.get(tag);
}
