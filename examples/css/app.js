// The script every CSS framework example shares: the same providers and "Try the key" box,
// so the pages differ only in their markup and colors. Run from the repository folder with
// `python3 -m http.server 8000` and open http://localhost:8000/examples/css/tailwind.html
// (or bootstrap.html, bulma.html).
import { defineConnectLlmProvider, finishSignIn, createStore, callModel, otari, openrouter, nanogpt, pollinations, openai, anthropic } from "../../src/index.js";

const providers = [otari(), openrouter(), nanogpt(), pollinations(), openai(), anthropic()];
const store = createStore();

// First, on every load: finish a sign-in coming back from the provider.
const result = await finishSignIn({ providers, store });
defineConnectLlmProvider();
const panel = document.querySelector("connect-llm-provider");
panel.store = store;
panel.providers = providers;
if (result && result.status !== "relayed") panel.showResult(result, { apply: false });

// "Try the key": the elements are found by id, whatever the framework's classes.
const prompt = document.getElementById("prompt");
const send = document.getElementById("send");
const answer = document.getElementById("answer");
const refresh = () => {
  const setup = store.active();
  send.disabled = !setup;
  send.textContent = setup ? `Send to ${setup.model}` : "Connect first";
};
for (const ev of ["llm-apply", "llm-signin", "llm-disconnect", "llm-remove"]) {
  panel.addEventListener(ev, (e) => { if (ev === "llm-apply") e.preventDefault(); setTimeout(refresh, 0); });
}
refresh();

send.onclick = async () => {
  const setup = store.active();
  if (!setup) return;
  send.disabled = true;
  answer.textContent = "…";
  try {
    const r = await callModel(setup, { messages: [{ role: "user", content: prompt.value }], max_tokens: 200 }, { providers });
    const body = await r.json().catch(() => null);
    answer.textContent = r.ok ? body?.choices?.[0]?.message?.content ?? "(empty answer)"
      : r.status === 429 || r.status === 503 ? `${setup.model} is busy right now. Pick another model, or try again in a few minutes.`
      : `The provider answered ${r.status}: ${body?.error?.message || "no details"}`;
  } catch (e) {
    answer.textContent = `The request failed: ${e.message}`;
  } finally {
    refresh();
  }
};
