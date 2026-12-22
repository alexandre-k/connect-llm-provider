// Encrypted saved keys: nothing readable in localStorage, unlock with the passphrase,
// wrong passphrases refused, new keys sealed, turning it off.
import { beforeEach, describe, expect, test } from "bun:test";

class MemoryStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
const { createStore } = await import("../src/headless.js");
const FAST = { iterations: 1000 }; // the default is 600,000; tests don't need the cost
let n = 0;
let store, local;
beforeEach(() => {
  local = new MemoryStorage();
  globalThis.localStorage = local;
  globalThis.sessionStorage = new MemoryStorage();
  store = createStore({ storeKey: `vault-test-${++n}` });
});
const raw = () => local.getItem(store.names.storeKey);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe("encryption at rest", () => {
  test("turning it on seals every key; localStorage holds no key", async () => {
    store.upsert({ provider: "openrouter", key: "sk-or-v1-secret-one", router: "https://openrouter.ai/api/v1", model: "m" });
    store.upsert({ provider: "otari", key: "otk_v1_secret_two", router: "https://api.otari.ai/api/v1", model: "m" }, { select: false });
    expect(store.encryption()).toBe("off");
    await store.enableEncryption("correct horse", FAST);
    expect(store.encryption()).toBe("unlocked");
    expect(raw()).not.toContain("secret");
    const saved = JSON.parse(raw());
    expect(saved.vault.kdf).toBe("PBKDF2-SHA-256");
    expect(saved.profiles.every((p) => p.key === "" && p.sealed?.iv && p.sealed?.ct)).toBe(true);
    // Unlocked in this tab, so the keys are there to use.
    expect(store.load().profiles.map((p) => p.key).sort()).toEqual(["otk_v1_secret_two", "sk-or-v1-secret-one"]);
  });

  test("after lock (or a new visit) the keys are locked until the right passphrase", async () => {
    const p = store.upsert({ provider: "openrouter", key: "sk-or-v1-secret-one", router: "https://openrouter.ai/api/v1", model: "m" });
    store.applyToTab(p);
    await store.enableEncryption("correct horse", FAST);
    store.lock();
    expect(store.encryption()).toBe("locked");
    expect(store.load().profiles[0]).toMatchObject({ key: "", locked: true });
    expect(store.active()).toBe(null);
    expect(globalThis.sessionStorage.getItem(store.names.tabKeyItem)).toBe(null);
    expect(await store.unlock("wrong")).toBe(false);
    expect(store.encryption()).toBe("locked");
    expect(await store.unlock("correct horse")).toBe(true);
    expect(store.load().profiles[0].key).toBe("sk-or-v1-secret-one");
    expect(store.active().key).toBe("sk-or-v1-secret-one");
  });

  test("a key saved while unlocked is sealed; a changed key drops its old sealed copy", async () => {
    await store.enableEncryption("pw", FAST);
    const p = store.upsert({ provider: "openrouter", key: "sk-or-v1-new-key", router: "https://openrouter.ai/api/v1", model: "m" });
    expect(raw()).not.toContain("new-key");
    await tick(50);
    expect(JSON.parse(raw()).profiles[0].sealed).toBeTruthy();
    store.upsert({ ...p, key: "sk-or-v1-replaced" });
    expect(JSON.parse(raw()).profiles[0].sealed).toBeUndefined(); // until it is sealed again
    await tick(50);
    store.lock();
    await store.unlock("pw");
    expect(store.load().profiles[0].key).toBe("sk-or-v1-replaced");
  });

  test("a key saved while locked stays in this tab and is sealed on unlock", async () => {
    await store.enableEncryption("pw", FAST);
    store.lock();
    store.upsert({ provider: "nanogpt", key: "sk-nano-while-locked", router: "https://api.nano-gpt.com/api/v1", model: "m" });
    expect(raw()).not.toContain("while-locked");
    expect(store.load().profiles[0].key).toBe("sk-nano-while-locked");
    await store.unlock("pw");
    expect(JSON.parse(raw()).profiles[0].sealed).toBeTruthy();
    expect(raw()).not.toContain("while-locked");
  });

  test("turning it off needs the passphrase and writes the keys back", async () => {
    store.upsert({ provider: "openrouter", key: "sk-or-v1-secret-one", router: "https://openrouter.ai/api/v1", model: "m" });
    await store.enableEncryption("pw", FAST);
    store.lock();
    expect(await store.disableEncryption("nope")).toBe(false);
    expect(await store.disableEncryption("pw")).toBe(true);
    expect(store.encryption()).toBe("off");
    expect(JSON.parse(raw()).profiles[0].key).toBe("sk-or-v1-secret-one");
    expect(JSON.parse(raw()).vault).toBeUndefined();
  });

  test("removing and clearing work while encrypted", async () => {
    const a = store.upsert({ provider: "openrouter", key: "sk-or-v1-a-key", router: "https://openrouter.ai/api/v1", model: "m" });
    await store.enableEncryption("pw", FAST);
    store.remove(a.id);
    expect(store.load().profiles).toEqual([]);
    expect(store.encryption()).toBe("unlocked");
    store.clear();
    expect(store.encryption()).toBe("off");
  });
});
