// Send one message with the key the visitor connected. Any framework calls it the same way.
import { headersFor } from "connect-llm-provider";
import { providers } from "./providers.js";

export async function ask(setup, text) {
  const r = await fetch(`${setup.router}/chat/completions`, {
    method: "POST",
    headers: headersFor(setup, providers),
    body: JSON.stringify({ model: setup.model, messages: [{ role: "user", content: text }], max_tokens: 200 }),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${new URL(setup.router).host} answered ${r.status}: ${body?.error?.message || "no details"}`);
  return body?.choices?.[0]?.message?.content ?? "(empty answer)";
}
