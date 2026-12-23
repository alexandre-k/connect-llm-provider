// Types for connect-llm-provider.

export interface Profile {
  id: string;
  name: string;
  /** The credential. Sent only to `router`, in the Authorization header. */
  key: string;
  model: string;
  /** OpenAI-compatible base URL, e.g. https://api.otari.ai/api/v1 */
  router: string;
  provider?: string;
  /** The key's spending limit as the provider reported it, e.g. "$5.00". */
  limit?: string;
  /** When the key expires (ISO 8601), when the provider said. */
  expiresAt?: string;
  /** How often the key's limit starts over, as the provider reported it. */
  limitReset?: "daily" | "weekly" | "monthly";
  runner: boolean;
  updatedAt: string;
  /** The key, encrypted, when encryption is on. */
  sealed?: { iv: string; ct: string };
  /** true when the key is encrypted and not unlocked in this tab (key is then ""). */
  locked?: boolean;
}
export type PublicSetup = Omit<Profile, "key"> & { hasKey: boolean; keyHint: string };

export interface StoreNames {
  storeKey: string; tabKeyItem: string; tabRouterItem: string; tabModelItem: string; looseKeyItem: string;
}
export interface Store {
  names: StoreNames;
  load(): { version: number; selectedId: string; updatedAt: string; profiles: Profile[] };
  selected(): Profile | null;
  upsert(profile: Partial<Profile>, opts?: { select?: boolean }): Profile | null;
  remove(id: string): ReturnType<Store["load"]>;
  /** Stop using the setup in use but keep it saved, so a later Connect reuses its key. */
  deselect(): ReturnType<Store["load"]>;
  clear(): ReturnType<Store["load"]>;
  select(id: string): ReturnType<Store["load"]>;
  applyToTab(setup: { key?: string; router?: string; model?: string } | null): void;
  /** The setup this tab uses, or null when none (or an empty one) is pinned, or its key is locked. */
  active(): { key: string; router: string; model: string } | null;
  /** Encrypted saved keys: "off", "locked" (passphrase not given in this tab) or "unlocked". */
  encryption(): "off" | "locked" | "unlocked";
  /** Encrypt every saved key, and every key saved from now on, with a passphrase (PBKDF2-SHA-256 + AES-GCM). */
  enableEncryption(passphrase: string, opts?: { iterations?: number }): Promise<void>;
  /** Unlock the saved keys in this tab. false for a wrong passphrase. */
  unlock(passphrase: string): Promise<boolean>;
  /** Forget the decrypted keys in this tab and stop using the setup here. */
  lock(): void;
  /** Save the keys without encryption again. false for a wrong passphrase. */
  disableEncryption(passphrase: string): Promise<boolean>;
}
export function createStore(options?: Partial<StoreNames> & { local?: Storage; session?: Storage }): Store;
export function guessName(p: { router?: string; model?: string }): string;
export function keyHint(key: string): string;
export function normalizeProfile(raw: unknown): Profile | null;

export interface Region { id: string; label: string; issuer: string; authorizeUrl: string; tokenUrl: string; revokeUrl?: string; router: string }
export type KeyExpiration = "1-hour" | "1-day" | "7-days" | "30-days" | "90-days" | "180-days" | "1-year" | "never";
export const KEY_EXPIRATIONS: KeyExpiration[];
/** What a sign-in lets the site suggest for the new key. The visitor can still change it on the provider's screen. */
export interface KeyOptions {
  /** unit: what the limit is counted in ("USD" unless set, e.g. "pollen"); max: the most the sign-in takes. */
  limit?: { default?: string; unit?: string; max?: number };
  /** How often the limit starts over. Sent only together with a limit. */
  limitReset?: { default?: LimitReset; choices?: LimitReset[] };
  expiration?: { default?: string; choices?: string[] };
}
export interface KeyCheck { valid: boolean | null; limit?: string; remaining?: string; expiresAt?: string; limitReset?: LimitReset }
export type LimitReset = "daily" | "weekly" | "monthly";
export const LIMIT_RESETS: LimitReset[];
interface ProviderBase {
  id: string; name: string; by?: string; fact?: string; router: string; model: string;
  keyPrefix?: string; manageUrl?: string; site?: string; regions?: Region[]; lifetimeMs: number;
  keyOptions?: KeyOptions;
  /** The provider's website icon, shown on its card. The initials show when there is none, it can't load, or the element has no-icons. */
  icon?: string | null;
  /** Defaults of earlier versions. A saved key with one of these moves to `model`. */
  retiredModels?: string[];
  routerForKey?(key: string): string;
  describeKey?(ctx: { key: string; router: string; fetch: typeof fetch }): Promise<{ limit?: string; limitReset?: LimitReset } | null>;
  /** Whether a saved key still works. Without it, the key is tried on `router`/models. */
  checkKey?(ctx: { key: string; router: string; fetch: typeof fetch }): Promise<KeyCheck>;
  /** Revoke a key at the provider, where a key may revoke itself. */
  revokeKey?(ctx: { key: string; router: string; fetch: typeof fetch }): Promise<boolean>;
}
export interface RedirectProvider extends ProviderBase {
  kind: "redirect";
  authorize(ctx: { challenge: string; state: string; redirectUri: string; clientId: string; region?: Region; keyLabel: string; limit?: string; limitReset?: LimitReset; expiration?: string }): string;
  /** The key, or the key with when it expires and its limit, when the provider says. */
  exchange(ctx: { code: string; verifier: string; redirectUri: string; clientId: string; region?: Region; fetch: typeof fetch }): Promise<string | { key: string; expiresAt?: string; limit?: string; limitReset?: LimitReset }>;
  /** The client ID the provider registered for this site; the site's origin when unset. */
  clientId?: string;
  /** The provider's sign-in address, shown as "Continue to …" when it has no regions. */
  signInUrl?: string;
  checkReply(params: URLSearchParams, region?: Region): string | null;
  /** The provider may send the code back without the state (OpenRouter): such a reply goes to the sign-in this tab or window holds. */
  replyMayLackState?: boolean;
}
export interface PopupProvider extends ProviderBase {
  kind: "popup"; origin: string; features: string;
  url(ctx: { siteOrigin: string }): string;
  accept(data: unknown): string | null;
}
/** A provider with no sign-in for websites: the visitor pastes a key, checked on `router`/models first. */
export interface KeyProvider extends Omit<ProviderBase, "lifetimeMs"> {
  kind: "key";
  /** Where the visitor makes a key. */
  keyUrl: string;
  /** Extra request headers the provider needs from a browser. Use headersFor() when you call the model. */
  headers: Record<string, string>;
  /** true: accepts requests from web pages; false: refuses them (needs `relay`); null: not checked. */
  browser: boolean | null;
  /** true when `router` is the site's own relay. */
  relayed: boolean;
}
/** The visitor's own OpenAI-compatible server: they type its address, a key if it needs one, and a model. */
export interface EndpointProvider {
  kind: "endpoint"; id: string; name: string; by?: string; fact?: string;
  /** The address the field suggests, e.g. http://localhost:11434/v1. */
  placeholder: string;
  /** The model to use when the visitor types none (else the first the server lists). */
  model: string;
  site: string; headers: Record<string, string>; browser: true; icon?: string | null;
}
export type Provider = RedirectProvider | PopupProvider | KeyProvider | EndpointProvider;
type KeyProviderOpts = { model?: string; icon?: string | null; /** The site's own server that forwards to the provider. It sees the key. */ relay?: string };
export function keyProvider(cfg: Partial<KeyProvider> & Pick<KeyProvider, "id" | "name" | "router" | "model" | "keyUrl"> & { relay?: string }): KeyProvider;
export function openai(opts?: KeyProviderOpts): KeyProvider;
export function anthropic(opts?: KeyProviderOpts): KeyProvider;
export function gemini(opts?: KeyProviderOpts): KeyProvider;
export function xai(opts?: KeyProviderOpts): KeyProvider;
export function deepseek(opts?: KeyProviderOpts): KeyProvider;
export function fireworks(opts?: KeyProviderOpts): KeyProvider;
export function cerebras(opts?: KeyProviderOpts): KeyProvider;
export function keyProviders(): KeyProvider[];
/** The visitor's own server (Ollama, LM Studio, vLLM, LiteLLM…). A server on localhost may take no key. */
export function ownServer(opts?: { id?: string; name?: string; placeholder?: string; model?: string; icon?: string | null }): EndpointProvider;
/** Whether an address is this computer's own (localhost). */
export function isLocalAddress(value: string): boolean;
/** Check the visitor's own server (its address, then GET /models), then save it. Nothing is saved unless it answers. */
export function connectWithEndpoint(provider: EndpointProvider, entry: { address: string; key?: string; model?: string }, opts?: { store?: Store; fetch?: typeof fetch }):
  Promise<{ providerId: string; status: "connected"; profile: Profile; models: string[] } | { providerId: string; status: "error"; code: "key_empty" | "address_empty" | "address_invalid" | "address_scheme" | "address_mixed" | "address_key-in-url" | "key_needed" | "key_refused" | "key_http" | "server_unreachable" | "model_needed" | "key_save_failed"; httpStatus?: number }>;
/** Authorization, Content-Type and any header the setup's provider needs from a browser. */
export function headersFor(setup: { key?: string; router?: string } | null, providers?: Provider[]): Record<string, string>;
/** Mark a model busy at a router (5 minutes when not given, one hour at most). The panel leaves it out of its list meanwhile. */
export function markModelBusy(router: string, model: string, opts?: { retryAfterMs?: number; status?: number }): void;
export function clearModelBusy(router: string, model: string): void;
/** When the model comes back (ms since epoch), or 0 when it's usable. */
export function modelBusyUntil(router: string, model: string): number;
export function nextModelReturn(): number;
export function retryAfterMs(response: Response): number | undefined;
/** 429 or 5xx marks the setup's model busy (for its Retry-After), 402 or 404 for an hour; a success notes it as working. */
export function reportModelResult(setup: { router: string; model: string } | null, response: Response): boolean;
/** Ask a model for a few tokens: notes it as working, or busy (429, 5xx) or left out for an hour (other errors). */
export function checkModel(setup: { key?: string; router: string; model: string }, opts?: { providers?: Provider[]; fetch?: typeof fetch; timeoutMs?: number }): Promise<{ ok: boolean; status?: number; reason?: "unreachable" | "timeout" }>;
/** Note that a model answered, so the panel lists it for a few hours. */
export function markModelWorks(router: string, model: string): void;
/** Whether a model answered a check or a call in the last few hours. */
export function modelWorks(router: string, model: string): boolean;
/** POST {router}/chat/completions with the setup's key, model and headers, and report the result. */
export function callModel(setup: { key?: string; router: string; model: string }, body: Record<string, unknown>, opts?: { providers?: Provider[]; fetch?: typeof fetch; signal?: AbortSignal }): Promise<Response>;
export const MODEL_STATUS_EVENT: "llm-model-status";
/** Run fn whenever a model is marked busy or usable in this tab. Returns an unsubscribe. */
export function onModelStatus(fn: () => void): () => void;
/** Check a pasted key against the provider, then save it. Nothing is saved unless the provider accepts it. */
export function connectWithKey(provider: KeyProvider, key: string, opts?: { store?: Store; fetch?: typeof fetch }):
  Promise<{ providerId: string; status: "connected"; profile: Profile; models: string[] } | { providerId: string; status: "error"; code: "key_empty" | "key_prefix" | "server_only" | "key_refused" | "key_http" | "key_unreachable" | "save_failed"; httpStatus?: number }>;

export function pkceProvider(cfg: Partial<RedirectProvider> & Pick<RedirectProvider, "id" | "name" | "router" | "model" | "authorize" | "exchange">): RedirectProvider;
export function popupProvider(cfg: Partial<PopupProvider> & Pick<PopupProvider, "id" | "name" | "router" | "model" | "origin" | "url" | "accept">): PopupProvider;
/** limit/expiration: what to suggest when the site or visitor picks none ("5" and "30-days" unless set; null for none). */
export function otari(opts?: { model?: string; icon?: string | null; limit?: string | null; expiration?: KeyExpiration | null; us?: Partial<Region>; eu?: Partial<Region> }): RedirectProvider;
/** limit/expiration: what to suggest when the site or visitor picks none (none unless set). */
export function openrouter(opts?: { model?: string; icon?: string | null; limit?: string | null; expiration?: KeyExpiration | null }): RedirectProvider;
export function packetwraithPay(opts: { app: string; icon?: string | null; wallet?: string; router?: string; model?: string; services?: string[] }): PopupProvider;
export function defaultProviders(): Provider[];

// Optional providers (none is in defaultProviders()). See docs/guide.md, "More providers".
/** NanoGPT: no registration. The visitor sets a daily, weekly or monthly cap on NanoGPT's consent screen. */
export function nanogpt(opts?: { model?: string; icon?: string | null; scope?: string }): RedirectProvider;
/** Poe: register a client at poe.com/api/clients and pass its ID. */
export function poe(opts: { clientId: string; icon?: string | null; model?: string }): RedirectProvider;
/** Hugging Face Inference Providers: register a public OAuth app (or a Client ID Metadata Document URL) and pass its client ID. */
export function huggingface(opts: { clientId: string; icon?: string | null; model?: string; scope?: string }): RedirectProvider;
/** Pollinations: optional App Key (pk_…) as client ID. limit is in pollen (at most 10); expiration from 1 day to 1 year. */
export function pollinations(opts?: { clientId?: string; icon?: string | null; model?: string; models?: string; limit?: string | null; expiration?: KeyExpiration | null }): RedirectProvider;
/** The optional providers that need no registration: NanoGPT and Pollinations. */
export function moreProviders(): RedirectProvider[];
export function providerForKey(providers: Provider[], key: string): Provider | null;

export type ErrorCode =
  | "denied" | "cancelled" | "popup_blocked" | "state_mismatch" | "wrong_issuer" | "expired"
  | "exchange_failed" | "storage_blocked" | "insecure" | "framed" | "no_popup" | "save_failed"
  /** The key saved in this browser no longer works (expired, revoked or spent); it was removed. Connect again for a new one. */
  | "saved_key_invalid";
export interface SignInResult {
  /** "relayed": this page was the sign-in window; it handed the reply to the page that opened it. */
  status: "connected" | "cancelled" | "failed" | "relayed";
  providerId: string;
  code?: ErrorCode;
  /** The provider's own words, when it gave any. */
  reason?: string;
  profile?: Profile;
  /** Connected with the key this browser already held for the provider: no new key was made. */
  reused?: boolean;
  /** With "relayed": whether this sign-in window closed itself. False when the browser refused; show "You can close this window". */
  closed?: boolean;
}
export interface SignIn {
  done: Promise<SignInResult>;
  /** Bring the provider's tab back to the front. */
  reopen(): boolean;
  cancel(): void;
}
export function availability(provider: Provider): { ok: boolean; reason?: "insecure" | "framed" | "no_popup" | "server_only" };
/**
 * Start a sign-in from a click: opens the provider in a new tab (or a small window).
 * By default a key this browser already holds for the provider (and region) is checked and
 * reused, with no window and no new key; `reuse: false` always makes a new key.
 * `limit` (USD) and `expiration` are suggested for a new key where the provider takes them.
 * A new key that replaces a saved one revokes it where the provider allows (`revokeReplaced`, default true).
 */
export function startSignIn(provider: Provider, opts?: {
  regionId?: string; siteName?: string; store?: Store; fetch?: typeof fetch; sameTab?: boolean;
  reuse?: boolean; limit?: string | number | null; expiration?: KeyExpiration | null; limitReset?: LimitReset | null; revokeReplaced?: boolean;
}): SignIn;
/** The limit and expiry a provider's sign-in will be asked for, after checking them against what it takes. */
export function keyOptionsFor(provider: Provider, asked?: { limit?: string | number | null; expiration?: string | null; limitReset?: string | null }): { limit?: string; expiration?: string; limitReset?: LimitReset };
/** The key this browser holds for a provider and account region, or null. */
export function savedKeyFor(provider: Provider, opts?: { store?: Store; regionId?: string }): Profile | null;
/** Whether a saved key still works: valid true, false (refused, expired, spent) or null (couldn't tell). */
export function checkSavedKey(provider: Provider, profile: Profile, opts?: { fetch?: typeof fetch; timeoutMs?: number }): Promise<KeyCheck>;
/** Revoke a key at the provider where it allows (Otari). False when it can't (OpenRouter: the visitor deletes it on openrouter.ai). */
export function revokeKey(provider: Provider, profile: Pick<Profile, "key" | "router">, opts?: { fetch?: typeof fetch }): Promise<boolean>;
/** Run at every page load, first. Finishes a sign-in that comes back to this page. */
export function finishSignIn(opts: { providers: Provider[]; store?: Store; fetch?: typeof fetch; relayWaitMs?: number }): Promise<SignInResult | null>;
export function hasPendingSignIn(): boolean;
export function signInHost(provider: Provider, regionId?: string): string;
export function keyLabelFor(siteName?: string): string;
/** @deprecated 0.1: use startSignIn(). */
export function startRedirect(provider: RedirectProvider, opts?: { regionId?: string; siteName?: string }): Promise<void>;
/** @deprecated 0.1: use startSignIn(). */
export function startPopup(provider: PopupProvider, opts?: { store?: Store }): Promise<SignInResult>;
export function checkAddress(value: string, opts?: { key?: string }):
  | { ok: true; url: string }
  | { ok: false; reason: "empty" | "invalid" | "scheme" | "mixed" | "key-in-url" };
/** Whether a model can answer a chat: false for picture, sound and embedding models. Takes an id or a /models entry. */
export function isChatModel(model: string | { id?: string; name?: string; type?: string; modality?: string; output_modalities?: string[]; architecture?: { modality?: string; output_modalities?: string[] } }): boolean;
export function testConnection(router: string, key?: string, opts?: { fetch?: typeof fetch; timeoutMs?: number; headers?: Record<string, string> }):
  Promise<{ ok: boolean; status?: number; ms?: number; models: string[]; prices?: Record<string, number>; reason?: "refused" | "unreachable" | "timeout" | "http" }>;

export interface SpecCheck {
  id: "key-not-in-url" | "key-not-in-cookie" | "key-matches-router" | "profiles-deletable" | "secure-context" | "not-framed" | "no-third-party-scripts" | "csp" | string;
  result: "pass" | "fail" | "warn" | "unknown";
  /** The Open Agentic Web MVP Profile rule, in short. */
  rule: string;
  /** What this page shows. */
  detail: string;
}
/** Checks this page against the Open Agentic Web key rules. Reads only. */
export function specChecks(opts?: { store?: Store; providers?: Provider[] }): SpecCheck[];

export const STRINGS: Record<string, string>;
export function fill(text: string, vars?: Record<string, string | number>): string;
/** The visitor-facing sentence for an error code. */
export function messageFor(code: ErrorCode | string, vars?: Record<string, string | number>, strings?: Record<string, string>): string;
export const CSS: string;

export class ConnectLlmProviderElement extends HTMLElement {
  providers: Provider[];
  store: Store;
  /** Any text in STRINGS, plus a provider's own words as "<id>.by", "<id>.fact" and "region.<id>". */
  strings: Record<string, string>;
  showResult(result: SignInResult, opts?: { apply?: boolean }): void;
}
export function defineConnectLlmProvider(tag?: string): CustomElementConstructor;

declare global {
  interface HTMLElementTagNameMap { "connect-llm-provider": ConnectLlmProviderElement }
  interface HTMLElementEventMap {
    /** A setup was chosen. Cancel it to stop the reload that the reload attribute asks for. */
    "llm-apply": CustomEvent<{ setup: PublicSetup }>;
    "llm-signin": CustomEvent<{ status: SignInResult["status"]; providerId: string; code?: ErrorCode; reused: boolean }>;
    /** Disconnect: the setup is no longer used here but stays saved. */
    "llm-disconnect": CustomEvent<{ id: string }>;
    /** id is "*" when every saved setup was forgotten. */
    "llm-remove": CustomEvent<{ id: string; wasActive: boolean }>;
  }
}
