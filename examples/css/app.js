// The script every CSS framework example shares: the panel with every option, its events,
// and a "Try the key" box, so the pages differ only in their markup and colors. Run from
// the repository folder with `python3 -m http.server 8000` and open
// http://localhost:8000/examples/css/tailwind.html (or bootstrap.html, bulma.html).
import { defineConnectLlmProvider, finishSignIn, createStore } from "../../src/index.js";
import { providers, switches, themes, layouts, languages, events, describe, summary, checks, ask } from "./showcase.js";

const store = createStore();

// First, on every load: finish a sign-in coming back from the provider. In the sign-in
// window itself this hands the code to the tab that opened it and closes the window.
const result = await finishSignIn({ providers, store });
defineConnectLlmProvider();
const panel = document.querySelector("connect-llm-provider");
panel.store = store;
panel.providers = providers;
if (result && result.status !== "relayed") panel.showResult(result, { apply: false });

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

// Every attribute as a switch, plus the theme and a translation through `strings`.
const options = $("options");
for (const s of switches) {
  // A switch starts as the page's markup has it, and encryption starts on.
  const on = panel.hasAttribute(s.attr) || s.on;
  const box = el("input", { type: "checkbox", checked: on });
  panel.toggleAttribute(s.attr, on);
  box.onchange = () => panel.toggleAttribute(s.attr, box.checked);
  options.append(el("label", {}, box, ` ${s.label} `, el("code", { textContent: s.attr })));
}
const pick = (label, values, onchange) => {
  const sel = el("select", {}, ...values.map((v) => el("option", { textContent: v })));
  sel.onchange = () => onchange(sel.value);
  options.append(el("label", {}, `${label} `, sel));
};
pick("Theme", themes, (t) => panel.setAttribute("theme", t));
pick("Layout", layouts, (l) => panel.setAttribute("layout", l));
pick("Strings", Object.keys(languages), (l) => { panel.strings = languages[l]; });

// The events, the setup in use, and the Open Agentic Web checks.
const log = $("log");
const status = $("status");
const prompt = $("prompt");
const send = $("send");
const answer = $("answer");
const refresh = () => {
  const setup = store.active();
  status.textContent = summary(store);
  send.disabled = !setup;
  send.textContent = setup ? `Send to ${setup.model}` : "Connect first";
  $("checks").replaceChildren(...checks(store).map((c) => el("li", { textContent: `${c.result}: ${c.text}` })));
};
for (const ev of events) {
  panel.addEventListener(ev, (e) => {
    if (ev === "llm-apply") e.preventDefault(); // this page refreshes itself instead of reloading
    log.prepend(el("li", { textContent: describe(e) }));
    while (log.children.length > 8) log.lastChild.remove();
    setTimeout(refresh, 0);
  });
}
refresh();

send.onclick = async () => {
  send.disabled = true;
  answer.textContent = "…";
  try { answer.textContent = await ask(store.active(), prompt.value); } catch (e) { answer.textContent = e.message; } finally { refresh(); }
};
