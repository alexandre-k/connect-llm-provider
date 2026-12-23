// Busy models: what marks a model busy, how long for, and callModel.
import { beforeEach, describe, expect, test } from "bun:test";

class MemoryStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
beforeEach(() => { globalThis.localStorage = new MemoryStorage(); });

const { callModel, checkModel, reportModelResult, markModelBusy, modelBusyUntil, nextModelReturn, retryAfterMs, anthropic, openrouter } = await import("../src/headless.js");
const setup = { key: "sk-or-v1-abc", router: "https://openrouter.ai/api/v1", model: "google/gemma-4-31b-it:free" };

describe("busy models", () => {
  test("a 429 marks the model busy for its Retry-After, a success clears it", () => {
    expect(reportModelResult(setup, new Response("{}", { status: 429, headers: { "Retry-After": "120" } }))).toBe(true);
    const until = modelBusyUntil(setup.router, setup.model);
    expect(until - Date.now()).toBeGreaterThan(115000);
    expect(until - Date.now()).toBeLessThanOrEqual(120000);
    expect(modelBusyUntil(setup.router + "/", setup.model)).toBe(until);
    expect(modelBusyUntil(setup.router, "other")).toBe(0);
    expect(nextModelReturn()).toBe(until);
    expect(reportModelResult(setup, new Response("{}", { status: 200 }))).toBe(false);
    expect(modelBusyUntil(setup.router, setup.model)).toBe(0);
  });

  test("503 waits 5 minutes by default; 400 and 401 don't mark it; waits are capped at an hour", () => {
    reportModelResult(setup, new Response("{}", { status: 503 }));
    expect(Math.round((modelBusyUntil(setup.router, setup.model) - Date.now()) / 60000)).toBe(5);
    expect(reportModelResult({ ...setup, model: "a" }, new Response("{}", { status: 400 }))).toBe(false);
    expect(reportModelResult({ ...setup, model: "b" }, new Response("{}", { status: 401 }))).toBe(false);
    markModelBusy(setup.router, "c", { retryAfterMs: 10 * 3600 * 1000 });
    expect(modelBusyUntil(setup.router, "c") - Date.now()).toBeLessThanOrEqual(3600 * 1000);
  });

  test("an expired wait is gone", () => {
    globalThis.localStorage.setItem("connect-llm-provider:busy-models", JSON.stringify({ [`${setup.router}|${setup.model}`]: { until: Date.now() - 1 } }));
    expect(modelBusyUntil(setup.router, setup.model)).toBe(0);
    expect(nextModelReturn()).toBe(0);
  });

  test("Retry-After as seconds or as a date", () => {
    expect(retryAfterMs(new Response("", { headers: { "Retry-After": "30" } }))).toBe(30000);
    const later = new Date(Date.now() + 90000).toUTCString();
    expect(retryAfterMs(new Response("", { headers: { "Retry-After": later } }))).toBeGreaterThan(85000);
    expect(retryAfterMs(new Response(""))).toBe(undefined);
  });

  test("callModel posts with the setup's model and the provider's headers, and reports the result", async () => {
    const seen = [];
    const fetch = async (url, init) => { seen.push({ url, init }); return new Response("{}", { status: 429 }); };
    const a = { key: "sk-ant-x", router: "https://api.anthropic.com/v1", model: "claude-haiku-4-5-20251001" };
    const r = await callModel(a, { messages: [{ role: "user", content: "hi" }], model: "ignored" }, { providers: [anthropic()], fetch });
    expect(r.status).toBe(429);
    expect(seen[0].url).toBe("https://api.anthropic.com/v1/chat/completions");
    expect(JSON.parse(seen[0].init.body).model).toBe("claude-haiku-4-5-20251001");
    expect(seen[0].init.headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(modelBusyUntil(a.router, a.model)).toBeGreaterThan(Date.now());
  });

  test("OpenRouter's default model is its free router", () => {
    expect(openrouter().model).toBe("openrouter/free");
  });

  test("checkModel: no answer in time is a timeout and the model sits out; a failed request is unreachable", async () => {
    const slow = () => Promise.reject(Object.assign(new Error("signal timed out"), { name: "TimeoutError" }));
    expect(await checkModel(setup, { fetch: slow })).toEqual({ ok: false, reason: "timeout" });
    expect(modelBusyUntil(setup.router, setup.model)).toBeGreaterThan(Date.now());
    const other = { ...setup, model: "other/model" };
    expect(await checkModel(other, { fetch: () => Promise.reject(new TypeError("Failed to fetch")) })).toEqual({ ok: false, reason: "unreachable" });
    expect(modelBusyUntil(other.router, other.model)).toBe(0);
  });
});
