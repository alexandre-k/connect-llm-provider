// Send one message with the key the visitor connected. Any framework calls it the same way.
// callModel sends the key, the model and any header the provider needs (Anthropic's). A 429
// or 503 marks the model busy, and the panel leaves it out of its list until it's back.
import { callModel } from "connect-llm-provider";
import { providers } from "./providers.js";

export async function ask(setup, text) {
  const r = await callModel(setup, { messages: [{ role: "user", content: text }], max_tokens: 200 }, { providers });
  const body = await r.json().catch(() => null);
  if (r.status === 429 || r.status === 503) throw new Error(`${setup.model} is busy right now. Pick another model, or try again in a few minutes.`);
  if (!r.ok) throw new Error(`${new URL(setup.router).host} answered ${r.status}: ${body?.error?.message || "no details"}`);
  return body?.choices?.[0]?.message?.content ?? "(empty answer)";
}
