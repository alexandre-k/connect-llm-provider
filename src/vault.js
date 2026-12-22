// vault.js - the crypto behind encrypted saved keys (optional). Web Crypto only:
// PBKDF2-SHA-256 turns the visitor's passphrase into an AES-GCM 256-bit key, and each saved
// key is sealed with its own random 96-bit IV. The passphrase and the derived key are never
// stored; the derived key lives in this tab's memory while the keys are unlocked.

// Spec: OWASP Password Storage (600,000 PBKDF2-HMAC-SHA256 iterations)
export const DEFAULT_ITERATIONS = 600000; // OWASP's 2023 figure for PBKDF2-HMAC-SHA256
const CHECK = "connect-llm-provider vault check";

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error("This browser can't encrypt here: it needs https or localhost.");
  return s;
};

/** A fresh random salt, as base64. */
// Spec: RFC 8018 §4.1 (a random salt of at least 8 bytes; 16 here)
export function newSalt() {
  return b64(globalThis.crypto.getRandomValues(new Uint8Array(16)));
}

/** The AES-GCM key for a passphrase and salt. Not extractable. */
// Spec: RFC 8018 §5.2 (PBKDF2 with HMAC-SHA-256); Web Crypto (deriveKey, non-extractable)
export async function deriveKey(passphrase, salt, iterations = DEFAULT_ITERATIONS) {
  const base = await subtle().importKey("raw", enc.encode(String(passphrase)), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Encrypt text: {iv, ct}, both base64. */
// Spec: NIST SP 800-38D §8.2 (a fresh random 96-bit IV for every encryption); Web Crypto (AES-GCM)
export async function seal(key, text) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt({ name: "AES-GCM", iv }, key, enc.encode(String(text)));
  return { iv: b64(iv), ct: b64(ct) };
}

/** Decrypt {iv, ct}; throws when the key is wrong or the data was changed. */
// Spec: NIST SP 800-38D §7.2 (decryption fails when the tag doesn't match); Web Crypto
export async function open(key, sealed) {
  const pt = await subtle().decrypt({ name: "AES-GCM", iv: unb64(sealed.iv) }, key, unb64(sealed.ct));
  return dec.decode(pt);
}

/** A sealed known text, to tell a wrong passphrase from a right one. */
export const sealCheck = (key) => seal(key, CHECK);
export async function checkKey(key, check) {
  try { return (await open(key, check)) === CHECK; } catch { return false; }
}
