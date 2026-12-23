// The demo page's script: every provider, exactly as a site runs it, then a message sent
// with the key it saved. Otari, OpenRouter, NanoGPT and Pollinations sign in with no
// registration. Poe, Hugging Face and Packetwraith Pay only sign in for a registered site,
// so they show once their ID is saved in the form on this page. The seven paste-a-key
// providers (OpenAI, Anthropic, Gemini…) take a key the visitor makes on their site.
import {
  defineConnectLlmProvider, finishSignIn, createStore, keyHint,
  otari, openrouter, nanogpt, pollinations, poe, huggingface, packetwraithPay,
  keyProviders, ownServer, callModel,
} from "../src/index.js";

const panel = document.querySelector("connect-llm-provider");
const modeEl = document.getElementById("mode");
const sendBtn = document.getElementById("send");
const answer = document.getElementById("answer");
const note = document.getElementById("try-note");
const promptEl = document.getElementById("prompt");
const IDS_ITEM = "connect-llm-provider-demo:ids";
const ID_FIELDS = ["poe", "huggingface", "pollinations", "packetwraith"];
// A client ID is a short token or, for Hugging Face, a metadata document's URL.
const ID_PATTERN = /^[A-Za-z0-9._~:/?#=&%+-]{1,200}$/;

function readIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(IDS_ITEM) || "{}");
    return Object.fromEntries(ID_FIELDS.filter((f) => typeof raw?.[f] === "string" && ID_PATTERN.test(raw[f])).map((f) => [f, raw[f]]));
  } catch {
    return {};
  }
}

const ids = readIds();
// Small suggested limits, so a test key can't spend much. Each provider's own screen lets
// the visitor change them.
const providers = [
  otari({ limit: "1", expiration: "1-day" }),
  openrouter({ limit: "1", expiration: "1-day" }),
  nanogpt(),
  pollinations({ limit: "1", expiration: "1-day", ...(ids.pollinations ? { clientId: ids.pollinations } : {}) }),
  ...(ids.poe ? [poe({ clientId: ids.poe })] : []),
  ...(ids.huggingface ? [huggingface({ clientId: ids.huggingface })] : []),
  ...(ids.packetwraith ? [packetwraithPay({ app: ids.packetwraith })] : []),
  ...keyProviders(),
  ownServer(),
];
const NOT_CONNECTED = "Connect first. This page then sends your message straight to the provider, with the key from this browser.";
const store = createStore();

function setMode(text) { modeEl.textContent = text; }

const signIns = providers.filter((p) => p.kind !== "key" && p.kind !== "endpoint").map((p) => p.name);
const pastes = providers.filter((p) => p.kind === "key").map((p) => p.name);
setMode(`Sign in with ${signIns.join(", ")}: Connect opens its site in a small window and saves a real key in this browser. Or, under Use my own model, paste a key from ${pastes.join(", ")}, or use your own server.`);
if (!isSecureContext) setMode("This page is not a secure context, so sign-in is off. Open it at http://localhost:8000/demo/ or http://127.0.0.1:8000/demo/, or over https.");
// First, on every load: finish a sign-in coming back from the provider's site. In the sign-in
// window itself this hands the code to the tab that opened it and closes the window.
const result = await finishSignIn({ providers, store });
if (result?.status === "relayed" && !result.closed) setMode("You're signed in. You can close this window.");
defineConnectLlmProvider();
panel.store = store;
panel.providers = providers;
if (result && result.status !== "relayed") panel.showResult(result, { apply: false });

// "Try the key": what a site does with the key once the visitor is connected.
function refresh() {
  const setup = store.active();
  sendBtn.disabled = !setup;
  note.textContent = setup
    ? `Connected: ${setup.model}, key ${keyHint(setup.key)}. Send goes straight to ${new URL(setup.router).host}.`
    : NOT_CONNECTED;
}
for (const ev of ["llm-apply", "llm-signin", "llm-disconnect", "llm-remove"]) {
  panel.addEventListener(ev, (e) => {
    if (ev === "llm-apply") e.preventDefault(); // no reload on this page
    setTimeout(refresh, 0);
  });
}
refresh();

sendBtn.onclick = async () => {
  const setup = store.active();
  if (!setup) return refresh();
  sendBtn.disabled = true;
  answer.textContent = "…";
  try {
    // callModel sends the key, the model and any header the provider needs (Anthropic's).
    // A 429 or 503 marks the model busy, and the panel leaves it out until it's back.
    const r = await callModel(setup, { messages: [{ role: "user", content: promptEl.value }], max_tokens: 200 }, { providers });
    const body = await r.json().catch(() => null);
    answer.textContent = r.ok ? (body?.choices?.[0]?.message?.content ?? "(empty answer)")
      : r.status === 429 || r.status === 503 ? `${setup.model} is busy right now (${r.status}). Pick another model in the panel, or try again in a few minutes.`
      : `The provider answered ${r.status}: ${body?.error?.message || "no details"}`;
  } catch (e) {
    answer.textContent = `The request failed: ${e.message}`;
  } finally {
    refresh();
  }
};

// The form for the providers that need a registered ID.
const form = document.getElementById("ids-form");
const idsError = document.getElementById("ids-error");
document.getElementById("redirect-uri").textContent = location.origin + location.pathname;
for (const f of ID_FIELDS) form.elements[f].value = ids[f] || "";
if (Object.keys(ids).length) document.getElementById("ids-details").open = false;
form.onsubmit = (e) => {
  e.preventDefault();
  const next = {};
  for (const f of ID_FIELDS) {
    const v = form.elements[f].value.trim();
    if (!v) continue;
    if (!ID_PATTERN.test(v)) {
      idsError.textContent = `That ${form.elements[f].closest("label").firstChild.textContent.trim()} has characters an ID doesn't use.`;
      form.elements[f].focus();
      return;
    }
    next[f] = v;
  }
  localStorage.setItem(IDS_ITEM, JSON.stringify(next));
  location.reload();
};
document.getElementById("ids-clear").onclick = () => {
  localStorage.removeItem(IDS_ITEM);
  location.reload();
};

// Light, dark, or whatever the page uses: the theme attribute.
for (const b of document.querySelectorAll("[data-theme]")) {
  b.onclick = () => {
    for (const o of document.querySelectorAll("[data-theme]")) o.setAttribute("aria-pressed", String(o === b));
    if (b.dataset.theme) panel.setAttribute("theme", b.dataset.theme);
    else panel.removeAttribute("theme");
  };
}
