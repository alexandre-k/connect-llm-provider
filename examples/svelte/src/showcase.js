// What every full example shows, in one place: all the providers that need no
// registration, every attribute as a switch, the events, a translation, and the checks.
// The framework files only draw these. Only examples/minimal/ stays minimal.
import { otari, openrouter, callModel, specChecks } from "connect-llm-provider";
import { nanogpt, pollinations } from "connect-llm-provider/more-providers";
import { openai, anthropic, gemini, xai, deepseek, fireworks, cerebras } from "connect-llm-provider/key-providers";

// Every OAuth provider that needs no registration, and every paste-a-key provider.
// Small suggestions for a demo: a $1 limit (1 pollen) and a 1-day expiry, which the
// visitor can still change on the provider's screen.
export const providers = [
  otari({ limit: "1", expiration: "1-day" }),
  openrouter({ limit: "1", expiration: "1-day" }),
  nanogpt(),
  pollinations({ limit: "1", expiration: "1-day" }),
  // These three sign in only for a site registered with them. Register this page's own
  // address as the redirect URI, then add:
  //   poe({ clientId: "…" }), huggingface({ clientId: "…" }), packetwraithPay({ app: "…" }),
  openai(),
  anthropic(),
  gemini(),
  xai(),
  deepseek(),
  fireworks(),
  cerebras(),
];

// Each attribute the panel takes, as a switch. encryption starts on, so the passphrase
// form shows in the saved list.
export const switches = [
  { attr: "encryption", label: "Offer encryption of saved keys", on: true },
  { attr: "simple", label: "Simple (fewest words)", on: false },
  { attr: "bare", label: "Bare (no border or shadow)", on: false },
  { attr: "hide-header", label: "Hide the header", on: false },
  { attr: "hide-saved", label: "Hide saved keys", on: false },
  { attr: "hide-footer", label: "Hide the privacy line", on: false },
];
export const themes = ["auto", "light", "dark"];
export const layouts = ["vertical", "horizontal"];

// The `strings` property replaces any text. A few in French, to show a translation.
export const languages = {
  English: {},
  Français: {
    title: "Choisissez votre IA",
    subtitle: "Connectez votre propre compte d'IA. Votre clé reste dans ce navigateur.",
    connect: "Se connecter",
    useSaved: "Utiliser la clé enregistrée",
    disconnect: "Se déconnecter",
    model: "Modèle",
    "openrouter.fact": "Des modèles gratuits pour commencer",
  },
};

// Every event the panel sends, and a line for the log. No event carries the key.
export const events = ["llm-apply", "llm-signin", "llm-disconnect", "llm-remove", "llm-unlock"];
export function describe(e) {
  const d = e.detail || {};
  const time = new Date().toLocaleTimeString();
  if (e.type === "llm-apply") return `${time} llm-apply: ${d.setup?.name || "?"}, model ${d.setup?.model || "?"}, key ${d.setup?.keyHint || "none"}`;
  if (e.type === "llm-signin") return `${time} llm-signin: ${d.providerId} ${d.status}${d.code ? ` (${d.code})` : ""}${d.reused ? ", saved key" : ""}`;
  if (e.type === "llm-disconnect") return `${time} llm-disconnect`;
  if (e.type === "llm-remove") return `${time} llm-remove: ${d.id === "*" ? "all" : "one"}${d.wasActive ? ", was in use" : ""}`;
  return `${time} ${e.type}`;
}

// What the page shows under the panel: the setup in use, and whether keys are encrypted.
export function summary(store) {
  const setup = store.active();
  const saved = store.selected();
  const enc = { off: "not encrypted", locked: "encrypted, locked", unlocked: "encrypted, unlocked" }[store.encryption()];
  return setup
    ? `In use: ${saved?.name || new URL(setup.router).host}, ${setup.model}${saved?.limit ? `, limit ${saved.limit}` : ""}. Saved keys: ${enc}.`
    : `Not connected. Saved keys: ${enc}.`;
}

// The Open Agentic Web key rules, checked on this page.
export function checks(store) {
  return specChecks({ store, providers }).map((c) => ({ result: c.result, text: `${c.rule} ${c.detail}` }));
}

// Send one message with the visitor's key. callModel adds the key, the model and any header
// the provider needs (Anthropic's), and notes whether the model answered.
export async function ask(setup, text) {
  if (!setup) throw new Error("Connect an AI first.");
  const r = await callModel(setup, { messages: [{ role: "user", content: text }], max_tokens: 200 }, { providers });
  const body = await r.json().catch(() => null);
  if (r.status === 429 || r.status >= 500) throw new Error(`${setup.model} can't answer right now. Pick another model, or try again in a few minutes.`);
  if (r.status === 402) throw new Error("This key has no credit left for that model.");
  if (!r.ok) throw new Error(`${new URL(setup.router).host} answered ${r.status}: ${body?.error?.message || "no details"}`);
  return body?.choices?.[0]?.message?.content ?? "(empty answer)";
}
