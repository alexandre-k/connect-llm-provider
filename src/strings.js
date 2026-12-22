// strings.js - every word the component shows, in plain English. Pass `strings` to
// override any of them (for translations). {name} placeholders are filled in.

export const STRINGS = {
  title: "Choose your AI",
  subtitle: "Pick what answers your questions on this site.",
  statusNone: "Not connected yet",
  statusInUse: "In use:",
  statusConnecting: "Connecting to {name}…",
  goesTo: "goes to",
  manageKey: "Manage this key on {name}",

  accountTitle: "Sign in with an AI account",
  accountDesc: "No key to copy. You approve a key and its spending limit on the provider's site.",
  providersLabel: "AI account providers",
  connect: "Connect",
  connectTo: "Connect to {name}",
  connecting: "Connecting…",
  connectAgain: "Connect again",
  useSaved: "Use saved key",
  useSavedTo: "Use the {name} key saved in this browser",
  newKey: "Get a new key",
  newKeyTo: "Get a new {name} key",
  savedKeyHere: "A {name} key ({hint}) is saved in this browser. Connect uses it again; no new key is made.",
  keyLimitsTitle: "Limits for the new key",
  keyLimit: "Spending limit (USD)",
  keyLimitIn: "Spending limit ({unit})",
  keyLimitNone: "No limit",
  keyExpiry: "Key expires after",
  keyLimitReset: "Limit starts over",
  "reset.none": "Never",
  "reset.daily": "daily",
  "reset.weekly": "weekly",
  "reset.monthly": "monthly",
  limitResets: "(resets {period})",
  keyLimitsNote: "Suggested to {site}. You can change them there before you approve.",
  keyLimitsProvider: "{name} sets what the key may spend in its own window.",
  "expiry.1-hour": "1 hour",
  "expiry.1-day": "1 day",
  "expiry.7-days": "7 days",
  "expiry.30-days": "30 days",
  "expiry.90-days": "90 days",
  "expiry.180-days": "180 days",
  "expiry.1-year": "1 year",
  "expiry.never": "Never",
  "expiry.default": "Provider's default",
  expiresOn: "expires {date}",
  opensWindow: "Opens in a small window.",
  regionLabel: "Where your {name} account is",
  backHere: "You'll go to the provider's site, then come back here.",
  unavailableInsecure: "Sign-in needs this page open over https, or on localhost.",
  unavailableFramed: "Sign-in needs this page open in its own tab.",
  unavailablePopup: "This browser can't open the sign-in window.",

  waitingText: "Finish picking a spending limit in the {site} tab. This panel updates as soon as you approve.",
  openAgain: "Open tab again",
  checkingSaved: "Checking the {name} key saved in this browser…",
  cancel: "Cancel",

  noticeConnected: "Connected to {name}. Your key is saved in this browser.",
  noticeCancelled: "The {name} sign-in was cancelled. Nothing changed.",
  windowDone: "You're signed in. You can close this window and go back to the page you came from.",
  noticeReused: "Connected to {name} with the key already saved in this browser. No new key was made.",
  failedTitle: "Access wasn't approved on {name}",
  tryAgain: "Try again",

  connected: "Connected",
  limit: "Limit:",
  keyEnding: "key {hint}",
  noKey: "no key",
  model: "Model",
  test: "Test connection",
  testing: "Testing…",
  testOk: "Connection is working.",
  testRefused: "{name} refused the key (error {status}). It may have been revoked or reached its limit. Connect again to get a new one.",
  testHttp: "{name} answered with error {status}. Try again in a moment.",
  testUnreachable: "Can't reach {host} from this page. Check your connection, or whether this site's settings block it.",
  disconnect: "Disconnect",
  disconnectNote: "Disconnect stops using this key here and keeps it saved, so Connect can use it again. Remove it below to forget it.",

  savedTitle: "Saved in this browser",
  savedEmpty: "No saved setups yet.",
  savedInUse: "In use",
  savedUse: "Use",
  savedRemove: "Remove",
  savedUseLabel: "Use {name}",
  savedRemoveLabel: "Remove {name}",
  savedLimit: "{limit} limit",
  forgetAll: "Forget all saved setups",
  clearConfirm: "Forget every saved setup and key on this site?",
  clearYes: "Forget all",
  clearNo: "Keep them",

  privacy: "Keys stay in this browser and go only to the service you pick. This site's server and partner sites never see them.",

  // Why a sign-in did not finish (codes from connect.js).
  err_denied: "You denied access or closed {site} before finishing. Nothing was saved and no spending limit was set.",
  err_cancelled: "The sign-in on {site} wasn't finished. Nothing was saved.",
  err_popup_blocked: "Your browser blocked the {name} window. Allow pop-ups for this site, then try again.",
  err_state_mismatch: "The reply didn't match the sign-in this tab started, so it was ignored. Nothing was saved.",
  err_wrong_issuer: "The reply didn't come from {name}'s sign-in, so it was ignored. Nothing was saved.",
  err_expired: "The sign-in took too long and expired. Nothing was saved.",
  err_exchange_failed: "{name} didn't hand over the key: {reason}.",
  err_storage_blocked: "This browser blocks storage for this site, so the key can't be saved. Allow site data, then try again.",
  err_insecure: "Sign-in needs this page open over https, or on localhost.",
  err_framed: "Sign-in needs this page open in its own tab.",
  err_no_popup: "This browser can't open the sign-in window.",
  err_save_failed: "The key arrived but this browser wouldn't save it.",
  err_saved_key_invalid: "The {name} key saved in this browser no longer works (it expired, was revoked or ran out of credit), so it was removed. Connect again to get a new one.",
  err_unknown: "Something went wrong with {name}. Nothing was saved.",
};

/** Fill {placeholders}. */
export function fill(text, vars = {}) {
  return String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

/** The visitor-facing sentence for a sign-in error code. */
export function messageFor(code, vars = {}, strings = STRINGS) {
  const key = `err_${code}`;
  return fill(strings[key] ?? STRINGS[key] ?? strings.err_unknown ?? STRINGS.err_unknown, { reason: "no reason given", ...vars });
}
