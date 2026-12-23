# API reference

Everything the package exports, and everything the `<connect-llm-provider>` element takes.
The [guide](guide.md) explains how the parts fit together, and [references.md](references.md)
lists the specs each one follows. Types are in [`index.d.ts`](../index.d.ts).

```js
import { defineConnectLlmProvider, otari, openrouter } from "connect-llm-provider"; // element + everything
import { createStore, startSignIn } from "connect-llm-provider/headless";         // no DOM, no element
import { openai, anthropic } from "connect-llm-provider/key-providers";            // paste-a-key providers
import "connect-llm-provider/define";                                              // registers the element
```

| Entry point | What it holds |
|---|---|
| `connect-llm-provider` | The element (`defineConnectLlmProvider`, `ConnectLlmProviderElement`), `CSS`, and everything in `headless`. |
| `connect-llm-provider/headless` | Store, sign-in, providers, models, checks and strings, with no element. |
| `connect-llm-provider/key-providers` | `keyProvider()` and the seven paste-a-key providers. |
| `connect-llm-provider/more-providers` | NanoGPT, Poe, Hugging Face and Pollinations. |
| `connect-llm-provider/define` | Importing it registers `<connect-llm-provider>` with the default providers. |

## The element

### `defineConnectLlmProvider(tag = "connect-llm-provider")`

Registers the element under `tag` (once) and returns its class. `ConnectLlmProviderElement`
is the class itself, if you want to extend it.

### Attributes

| Attribute | Value | What it does |
|---|---|---|
| `site-name` | Text | Your site's name, put in the label of every key the provider makes ("My Site (example.com)"). |
| `theme` | `light`, `dark`, `auto` | The color scheme. Without it, the page's `color-scheme` decides. |
| `layout` | `vertical`, `horizontal` | How the provider cards are laid out. `vertical` (the default) stacks them in a panel at most 420px wide. `horizontal` puts them side by side, as many as fit (each at least 240px), and lets the panel take its container's full width. |
| `own-open` | Boolean | Opens "Use my own model" at first. Without it, that section opens by itself only while one of its setups is in use. |
| `bare` | Boolean | Drops the panel's own border, padding and shadow, to sit inside a card of yours. |
| `simple` | Boolean | The fewest words, for the least technical visitors. A saved key is used behind a plain Connect. Left out: the notes about saved keys, Replace key, the Disconnect note, the providers' own notes, the key's expiry date, the Test connection button, Find more models, the "Connection is working." line and the whole "Saved in this browser" list (Connect still uses a saved key). A line shows only when the panel switched models or something failed. Encryption is left out too, even with `encryption` set: no form, and no note about a locked key. If saved keys on the site are already encrypted and locked, Connect ignores them and signs in again, and that new key stays in the tab until the keys are unlocked on a full panel. |
| `encryption` | Boolean | Offers the visitor to encrypt their saved keys with a passphrase. The form also shows whenever encryption is already on. |
| `no-icons` | Boolean | Shows each provider's initials instead of its website icon, so the page loads no image from the providers' sites. |
| `hide-header` | Boolean | Leaves out the title and the status line. |
| `hide-saved` | Boolean | Leaves out the list of setups saved in this browser. |
| `hide-footer` | Boolean | Leaves out the privacy line. |
| `no-auto-finish` | Boolean | The element doesn't run `finishSignIn()` when it's added to the page. Use it when you run `finishSignIn()` yourself before rendering, and pass the result to `showResult()`. |
| `reload` | Boolean | Reloads the page after a setup is applied, unless an `llm-apply` listener calls `preventDefault()`. |

### Properties

| Property | Type | Default | What it is |
|---|---|---|---|
| `providers` | `Provider[]` | `defaultProviders()` (Otari, OpenRouter) | The providers to offer, in order. Set it as a property, not an attribute. Pass the same list to `finishSignIn()`. |
| `store` | `Store` | `createStore()` | Where setups are kept. |
| `strings` | `Record<string, string>` | `STRINGS` | Text to replace, merged over the defaults. Every key is in [`src/strings.js`](../src/strings.js). A provider's own words are `"<id>.by"`, `"<id>.fact"`, and a region's label is `"region.<id>"`. `{name}`-style placeholders are filled in. |

```js
panel.strings = {
  title: "Choisissez votre IA",
  connect: "Se connecter",
  "openrouter.fact": "Des modèles gratuits pour commencer",
};
```

### Methods

| Method | What it does |
|---|---|
| `showResult(result, { apply = true })` | Shows what a sign-in came to: the result of `finishSignIn()` or `startSignIn().done`. A connected result is applied (`llm-apply`) unless `apply` is `false`, which you pass when the page already started with that setup. |
| `t(key, vars)` | The element's text for a key, with `vars` filled in. |

### Events

All events bubble and cross the shadow root (`composed`). The key itself is never in an event.

| Event | `detail` | When |
|---|---|---|
| `llm-apply` | `{ setup }`: the setup without its key (`id`, `name`, `router`, `model`, `provider`, `limit`, `expiresAt`, `hasKey`, `keyHint`, …) | A setup was chosen, connected or changed (a new model too). Cancelable: `preventDefault()` stops the `reload`. |
| `llm-signin` | `{ status, providerId, code, reused }` | A sign-in or a pasted key ended. `status` is `connected`, `cancelled` or `failed`; `code` is an [error code](#error-codes). |
| `llm-disconnect` | `{ id }` | The visitor pressed Disconnect. The setup stays saved. |
| `llm-remove` | `{ id, wasActive }` | The visitor removed a saved setup. `id` is `"*"` when they forgot all of them. |
| `llm-unlock` | none | The visitor unlocked their encrypted saved keys. |

```js
panel.addEventListener("llm-apply", (e) => {
  e.preventDefault();                 // no reload: re-render instead
  showModel(e.detail.setup.model);
});
```

### Slots

| Slot | Where |
|---|---|
| `before-providers` | Above the provider list, for a card of your own. |
| `after-providers` | Below the provider list, for example "Coming soon" or a help link. |
| `before-account`, `after-account` | Older names for the two above. They still work. |

```html
<connect-llm-provider>
  <p slot="after-providers">Not sure? <a href="/help/ai">How this works</a></p>
</connect-llm-provider>
```

### CSS parts

Style them from the page with `::part()`.

| Part | What it is |
|---|---|
| `panel` | The whole panel. |
| `header` | The title, subtitle and status. |
| `status` | The status line ("Not connected yet", "In use: …"). |
| `notice` | The notice after a sign-in (`data-tone` is `ok`, `info` or `bad`). |
| `provider-tile` | One provider (`data-provider` is its id). |
| `connect-button` | A tile's Connect, Use saved key or Check and save key button. |
| `key-field` | The paste-a-key field. |
| `limit-fields` | The spending limit, expiry and reset period of a new key. |
| `connected-details` | The connected tile's limit, model, Test connection and Disconnect. |
| `saved-list` | The setups saved in this browser. |
| `vault` | The encryption form. |
| `footer` | The privacy line. |

### CSS custom properties

Set them on the element. Colors default to `light-dark()` pairs, so one value works only for
one scheme unless you write your own `light-dark()`.

| Property | What it colors or sets |
|---|---|
| `--llm-bg`, `--llm-surface`, `--llm-surface-2`, `--llm-hover` | Panel background, tiles, inset boxes, hover. |
| `--llm-ink`, `--llm-muted` | Text, secondary text. |
| `--llm-line`, `--llm-line-strong` | Borders. |
| `--llm-accent`, `--llm-accent-hover`, `--llm-on-accent` | Buttons and links, and text on them. |
| `--llm-ok`, `--llm-ok-bg`, `--llm-ok-ink` | Connected, success. |
| `--llm-warn`, `--llm-warn-bg` | Warnings. |
| `--llm-bad`, `--llm-bad-bg`, `--llm-bad-ink`, `--llm-on-bad` | Errors, the remove buttons. |
| `--llm-radius`, `--llm-shadow` | Corner radius, panel shadow. |
| `--llm-font`, `--llm-font-display`, `--llm-font-mono` | Body, title and code fonts. |

`CSS` is the element's whole stylesheet as text, if you need it elsewhere.

## Store

### `createStore(options?)`

Where setups are kept. Saved setups are in `localStorage` (`nsweb-byok-profiles-v1`, where
the Open Agentic Web browser runtime reads them). The setup a tab uses is in that tab's
`sessionStorage`. `options` can rename every item (`storeKey`, `tabKeyItem`,
`tabRouterItem`, `tabModelItem`, `looseKeyItem`) and pass other storages (`local`,
`session`).

| Method | Returns | What it does |
|---|---|---|
| `active()` | `{ key, router, model }` or `null` | The setup this tab uses, for your model calls. `null` when none, or when its key is locked. |
| `load()` | `{ version, selectedId, updatedAt, profiles }` | Everything saved. |
| `selected()` | `Profile` or `null` | The saved setup in use. |
| `upsert(profile, { select })` | `Profile` | Adds or updates a setup. |
| `select(id)`, `deselect()` | the saved data, as `load()` | Use a saved setup, or stop using one (it stays saved). |
| `remove(id)`, `clear()` | the saved data, as `load()` | Forget one setup, or all of them. |
| `applyToTab(setup)` | nothing | Make a setup this tab's own. |
| `encryption()` | `"off"`, `"locked"`, `"unlocked"` | Whether saved keys are encrypted, and whether this tab has the passphrase. |
| `enableEncryption(passphrase, { iterations })` | `Promise<void>` | Encrypt every saved key, and every key saved later. |
| `unlock(passphrase)` | `Promise<boolean>` | Decrypt the keys in this tab. `false` for a wrong passphrase. |
| `lock()` | nothing | Forget the decrypted keys in this tab. |
| `disableEncryption(passphrase)` | `Promise<boolean>` | Save the keys in plain text again. |

A `Profile` has `id`, `name`, `key`, `router`, `model`, `provider`, and when the provider said
so `limit`, `limitReset` and `expiresAt`. With encryption on, it also has `sealed`, and
`locked: true` while the passphrase hasn't been given.

Helpers: `guessName({ router, model })`, `keyHint(key)` ("…3f9a"), `normalizeProfile(raw)`,
`LIMIT_RESETS` (`["daily", "weekly", "monthly"]`).

## Sign-in

| Function | What it does |
|---|---|
| `finishSignIn({ providers, store, fetch, relayWaitMs })` | Run first on every page load. Finishes a sign-in that comes back to this page, or, in the sign-in window, hands the reply to the tab that opened it. Resolves to a `SignInResult` or `null`. |
| `startSignIn(provider, opts)` | From a click. Opens the provider's sign-in in a small window and returns `{ done, reopen(), cancel() }`. A key this browser already holds for the provider is checked and used again unless `reuse: false`. Options: `regionId`, `siteName`, `store`, `fetch`, `sameTab`, `reuse`, `limit`, `expiration`, `limitReset`, `revokeReplaced`. |
| `connectWithEndpoint(provider, { address, key, model }, { store, fetch })` | For `ownServer()`: checks the address, then the server's `GET /models`, then saves it. A server on localhost may take no key; any other needs one. The model is the one typed, else the provider's, else the first the server lists. |
| `connectWithKey(provider, key, { store, fetch })` | For a paste-a-key provider: checks the key with `GET /models`, then saves it. Nothing is saved unless the provider accepts it. |
| `hasPendingSignIn()` | Whether a sign-in from this tab is waiting to finish. |
| `availability(provider)` | `{ ok, reason }`: whether this page can use the provider (`insecure`, `framed`, `no_popup`, `server_only`). |
| `savedKeyFor(provider, { store, regionId })` | The key this browser holds for a provider, or `null`. |
| `checkSavedKey(provider, profile, { fetch })` | Whether a saved key still works: `{ valid: true / false / null, limit, remaining, expiresAt }`. |
| `revokeKey(provider, profile, { fetch })` | Deletes a key at the provider where it can (Otari, NanoGPT). `false` where it can't. |
| `keyOptionsFor(provider, asked)` | The limit, expiry and reset period the provider's sign-in will be asked for. |
| `KEY_EXPIRATIONS` | `["1-hour", "1-day", "7-days", "30-days", "90-days", "180-days", "1-year", "never"]`. |
| `signInHost(provider, regionId)`, `keyLabelFor(siteName)` | The host the visitor signs in at, and a key's label. |
| `startRedirect()`, `startPopup()` | Deprecated since 0.1: use `startSignIn()`. |

A `SignInResult` is `{ status, providerId, code?, reason?, profile?, reused?, closed? }`.
`status` is `connected`, `cancelled`, `failed`, or `relayed` in the sign-in window.

### Error codes

`messageFor(code, vars)` gives the sentence for each, in the element's words.

| Code | When |
|---|---|
| `denied` | The visitor refused on the provider's site. |
| `cancelled` | They closed the provider's window or pressed Cancel. |
| `popup_blocked` | The browser blocked the sign-in window. |
| `state_mismatch` | The reply wasn't for the sign-in this tab started. |
| `wrong_issuer` | The reply didn't come from the provider (RFC 9207). |
| `expired` | The sign-in took longer than the provider allows. |
| `exchange_failed` | The provider didn't hand over the key; `reason` has its words. |
| `storage_blocked`, `save_failed` | The browser wouldn't keep the key. |
| `saved_key_invalid` | The saved key no longer works and was removed. |
| `insecure`, `framed`, `no_popup` | The page can't run a sign-in: http, inside a frame, or no `window.open`. |
| `key_empty`, `key_prefix`, `key_refused`, `key_http`, `key_unreachable`, `key_server_only` | A pasted key was empty, didn't look like the provider's, was refused, failed, couldn't reach the provider, or the provider refuses web pages. |

## Providers

| Function | Provider | Notes |
|---|---|---|
| `otari({ model, limit, expiration, us, eu })` | Otari by Mozilla.ai | US and EU accounts. Suggests a $5 limit and 30 days unless set (`null` for none). Revokes keys. |
| `openrouter({ model, limit, expiration })` | OpenRouter | Default model `openrouter/free`. |
| `packetwraithPay({ app, wallet, router, model, services })` | Packetwraith Pay | Popup wallet. `app` is the ID the wallet registered for your site. |
| `nanogpt({ model, scope })` | NanoGPT | No registration. Revokes keys. |
| `poe({ clientId, model })` | Poe | Register a client at poe.com. |
| `huggingface({ clientId, model, scope })` | Hugging Face Inference Providers | A public OAuth app, or a Client ID Metadata Document URL. |
| `pollinations({ clientId, model, models, limit, expiration })` | Pollinations | App Key optional. `limit` is in pollen. |
| `defaultProviders()` | | `[otari(), openrouter()]`. |
| `moreProviders()` | | `[nanogpt(), pollinations()]`, the optional ones with no registration. |
| `providerForKey(providers, key)` | | The provider a key belongs to, by its prefix. |

Paste-a-key providers, from `connect-llm-provider/key-providers` (also in the main entry):
`openai()`, `anthropic()`, `gemini()`, `xai()`, `deepseek()`, `fireworks()`, `cerebras()`, each
with `{ model, relay }`, and `keyProviders()` for all seven. `relay` is your own server
address that forwards to the provider; it sees the key.

`ownServer({ placeholder, model, name })` is the visitor's own server: Ollama or LM Studio on
their computer, vLLM, LiteLLM, or any other OpenAI-compatible service. Its tile asks for the
address, a key (not needed on localhost) and a model. The server has to accept requests from
the page (CORS); for Ollama, set `OLLAMA_ORIGINS`. A page with a Content Security Policy also
has to allow the server in `connect-src`, for example `http://localhost:* http://127.0.0.1:*`
for a model on the visitor's computer, or `https:` for any server.

When the list has sign-in providers too, the paste-a-key providers and `ownServer()` sit
together under **Use my own model**, closed behind a Show button until the visitor opens it,
`own-open` is set, or one of them is in use. With no sign-in provider in the list they make
the list, as before.

### Your own provider

| Function | For |
|---|---|
| `pkceProvider(cfg)` | OAuth 2.0 with PKCE. `cfg`: `id`, `name`, `router`, `model`, `authorize(ctx)` (returns the sign-in URL), `exchange(ctx)` (swaps the code for a key), and optionally `by`, `fact`, `site`, `keyPrefix`, `manageUrl`, `clientId`, `regions`, `keyOptions`, `icon`, `checkReply`, `checkKey`, `describeKey`, `revokeKey`, `retiredModels`, `lifetimeMs`. |
| `popupProvider(cfg)` | A window that posts the key back. `cfg`: `id`, `name`, `router`, `model`, `origin` (the only origin accepted), `url({ siteOrigin })`, `accept(data)` (returns the key or `null`), and optionally `icon`. |
| `keyProvider(cfg)` | A pasted key. `cfg`: `id`, `name`, `router`, `model`, `keyUrl`, and optionally `keyPrefix`, `headers`, `browser` (`true`, `false` or `null`), `relay`, `icon`. |

`icon` is the address of the provider's website icon, shown on its card; `null` or no
`icon` shows its initials. Every built-in provider takes `icon` in its options too, to change
or remove it. See [Provider icons](references.md#provider-icons) for which ones have an icon
by default, and why.

`retiredModels` lists default models of earlier versions: a key saved with one moves to
`model`. The guide has a [full `pkceProvider()` example](guide.md#providers).

## Models

| Function | What it does |
|---|---|
| `headersFor(setup, providers)` | `Authorization`, `Content-Type`, and any header the provider needs from a browser (Anthropic's). Use it for your own model calls. |
| `callModel(setup, body, { providers, fetch, signal })` | `POST {router}/chat/completions` with the setup's key and model, and notes how the model did. Returns the `Response`. |
| `checkModel(setup, { providers, fetch, timeoutMs })` | Asks a model for a few tokens. `{ ok, status, reason }`; `reason` is `"timeout"` when the model gave no answer in time (it is then busy for a few minutes) or `"unreachable"` when the request failed. |
| `testConnection(router, key, { fetch, timeoutMs, headers })` | `GET /models`: `{ ok, status, ms, models, prices, reason }`. `models` leaves out picture, sound and embedding models, and models marked unavailable. |
| `isChatModel(model)` | Whether a model id, or a `/models` entry, can answer a chat. |
| `reportModelResult(setup, response)` | Notes how a model did after your own `fetch`: 429 or 5xx is busy for its `Retry-After`, 402 or 404 for an hour, a success marks it as working. |
| `modelWorks(router, model)`, `markModelWorks(router, model)` | Whether a model answered in the last six hours, and noting that it did. The panel lists only these. |
| `markModelBusy(router, model, { retryAfterMs, status })`, `clearModelBusy(router, model)` | Mark a model busy, or usable again. |
| `modelBusyUntil(router, model)`, `nextModelReturn()` | When a busy model comes back (ms since epoch), or `0`; the soonest of all. |
| `retryAfterMs(response)` | A reply's `Retry-After`, in ms. |
| `onModelStatus(fn)` | Runs `fn` when a model is marked busy or working in this tab. Returns an unsubscribe. `MODEL_STATUS_EVENT` (`"llm-model-status"`) is also dispatched on `window`. |

## Checks and strings

| Export | What it is |
|---|---|
| `specChecks({ store, providers })` | Checks this page against the Open Agentic Web key rules: a list of `{ id, result, rule, detail }`, `result` being `pass`, `fail`, `warn` or `unknown`. Reads only. |
| `checkAddress(value, { key })` | Whether a router address is acceptable: `{ ok, url }` or `{ ok: false, reason }` (`empty`, `invalid`, `scheme`, `mixed`, `key-in-url`). |
| `STRINGS` | Every text of the element, in English. |
| `fill(text, vars)` | Fills `{name}` placeholders. |
| `messageFor(code, vars, strings)` | The sentence for an error code. |
