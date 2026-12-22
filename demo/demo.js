// The demo page's script: the real OpenRouter sign-in, exactly as a site runs it, then a
// message sent with the key it saved.
import { defineConnectLlmProvider, finishSignIn, openrouter, createStore, keyHint } from "../src/index.js";

const panel = document.querySelector("connect-llm-provider");
const modeEl = document.getElementById("mode");
const sendBtn = document.getElementById("send");
const answer = document.getElementById("answer");
const note = document.getElementById("try-note");
const promptEl = document.getElementById("prompt");
const providers = [openrouter({ limit: "1", expiration: "1-day" })];
const NOT_CONNECTED = "Connect first. This page then sends your message straight to the provider, with the key from this browser.";
const store = createStore();

function setMode(text) { modeEl.textContent = text; }

setMode("Connect opens openrouter.ai in a small window and saves a real key in this browser. It is a real OpenRouter key: you can see and delete it at openrouter.ai/settings/keys.");
if (!isSecureContext) setMode("This page is not a secure context, so sign-in is off. Open it at http://localhost:8000/demo/ or http://127.0.0.1:8000/demo/, or over https.");
// First, on every load: finish a sign-in coming back from openrouter.ai. In the sign-in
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
    const r = await fetch(`${setup.router}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${setup.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: setup.model, messages: [{ role: "user", content: promptEl.value }], max_tokens: 200 }),
    });
    const body = await r.json().catch(() => null);
    answer.textContent = r.ok ? (body?.choices?.[0]?.message?.content ?? "(empty answer)") : `The provider answered ${r.status}: ${body?.error?.message || "no details"}`;
  } catch (e) {
    answer.textContent = `The request failed: ${e.message}`;
  } finally {
    refresh();
  }
};
