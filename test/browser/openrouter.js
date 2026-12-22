// A manual, in-browser test of the OpenRouter sign-in. See openrouter.html and the README
// ("Try the OpenRouter sign-in in your browser"). It loads the package's own source, so
// serve the repository folder, not this one.
import { defineConnectLlmProvider, finishSignIn, openrouter, createStore, checkSavedKey, keyHint, specChecks } from "../../src/index.js";

const logEl = document.getElementById("log");
const log = (...parts) => {
  const line = parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p, null, 2))).join(" ");
  logEl.textContent += `${new Date().toLocaleTimeString()}  ${line}\n`;
};

if (!isSecureContext) log("This page is not a secure context. Open it at http://localhost:8000 or http://127.0.0.1:8000, not a LAN address, or the sign-in is off.");

const providers = [openrouter({ limit: "1", expiration: "1-day" })];
const store = createStore();

// First, on every load: finishes a sign-in coming back from openrouter.ai. In the sign-in
// window itself it hands the code to this tab and closes that window ("relayed").
const result = await finishSignIn({ providers, store });
if (result) log("finishSignIn:", { status: result.status, code: result.code, reason: result.reason, closed: result.closed });
if (result?.status === "relayed" && !result.closed) document.body.prepend(Object.assign(document.createElement("p"), { textContent: "You're signed in. You can close this window." }));

defineConnectLlmProvider();
const panel = document.querySelector("connect-llm-provider");
panel.store = store;
panel.providers = providers;
if (result && result.status !== "relayed") panel.showResult(result, { apply: false });

panel.addEventListener("llm-signin", (e) => log("llm-signin:", e.detail));
panel.addEventListener("llm-apply", (e) => { e.preventDefault(); log("llm-apply:", e.detail.setup); });
panel.addEventListener("llm-disconnect", (e) => log("llm-disconnect:", e.detail));
panel.addEventListener("llm-remove", (e) => log("llm-remove:", e.detail));

document.getElementById("chat").onclick = async () => {
  const setup = store.active();
  if (!setup) return log("No AI connected yet: select Connect on OpenRouter first.");
  log(`Asking ${setup.model} with key ${keyHint(setup.key)}…`);
  try {
    const r = await fetch(`${setup.router}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${setup.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: setup.model, messages: [{ role: "user", content: "Say hello in five words." }], max_tokens: 40 }),
    });
    const body = await r.json().catch(() => null);
    log(`HTTP ${r.status}:`, body?.choices?.[0]?.message?.content ?? body?.error ?? body);
  } catch (e) {
    log("Request failed:", String(e));
  }
};

document.getElementById("check").onclick = async () => {
  const saved = store.load().profiles.find((p) => p.provider === "openrouter");
  if (!saved) return log("No OpenRouter key is saved in this browser.");
  log("checkSavedKey:", await checkSavedKey(providers[0], saved));
};

document.getElementById("spec").onclick = () => {
  for (const c of specChecks({ store, providers })) log(`${c.result.padEnd(7)} ${c.id}: ${c.detail}`);
};

document.getElementById("clear").onclick = () => { logEl.textContent = ""; };
