# connect-llm-provider

**Let visitors use their own LLM provider on your site, by signing in with OAuth.** A drop-in
web component and a small headless library for agentic websites. A visitor signs in with their
own AI account, approves a key and its spending limit on the provider's site, and comes right
back. There is no key to copy. Keys stay in the visitor's browser and go only to the provider
they picked.

(Earlier versions were published as `byok-connect`.)

- **Built-in providers**: Otari by Mozilla.ai (US and EU accounts), OpenRouter, and the
  Packetwraith Pay credits wallet. **Optional**, off unless you add them: NanoGPT, Poe,
  Hugging Face Inference Providers and Pollinations (see [More providers](#more-providers-optional)),
  and seven providers that take a pasted key: OpenAI, Anthropic, Google Gemini, xAI, DeepSeek,
  Fireworks AI and Cerebras (see [Providers that take a pasted key](#providers-that-take-a-pasted-key)).
  Add your own in a few lines with `pkceProvider()` (OAuth 2.0 + PKCE) or `popupProvider()`
  (popup + postMessage).
- **Errors handled for you**: every way a sign-in can stop (denied, cancelled, pop-up
  blocked, wrong state, wrong issuer, expired, storage blocked, insecure page, framed page)
  has a code and a plain sentence the visitor can act on (`messageFor(code)`).
- **Testable**: `testConnection()` checks the key against the provider and lists its models;
  `specChecks()` checks a page against the Open Agentic Web key rules, for your test suite.
- **Compliant with the Open Agentic Web MVP Profile 0.3** (Cognizant AI Lab), sections 4 and 5;
  see below.
- **No dependencies, no build step.** Plain ES modules, a custom element with Shadow DOM,
  no `innerHTML` (works under Trusted Types) and a constructed stylesheet (works under
  `style-src 'self'`). Translatable, light and dark themes, `::part()` hooks.
- **Works in any framework**: React, Vue, Svelte and Angular, or none. See [Frameworks](#frameworks)
  and the runnable apps in `examples/`.
- **Sources**: [docs/references.md](docs/references.md) lists the RFCs, specs and provider
  docs each feature follows, and what each provider supports and doesn't.
- **Works with the agentic-web / nsDeploy browser runtime**: it saves setups where that
  runtime reads them (`nsweb-byok-profiles-v1`), so no glue code is needed.

## Install

```sh
npm install connect-llm-provider
```

## Use

The shortest version is two lines, with no settings: Otari and OpenRouter, and the panel
finishes the sign-in by itself ([examples/minimal](examples/minimal/)).

```html
<connect-llm-provider simple></connect-llm-provider>
<script type="module" src="https://cdn.jsdelivr.net/npm/connect-llm-provider@0.3/src/define.js"></script>
```

With your own providers and a page that reacts to the visitor's choice:

```html
<connect-llm-provider site-name="My Site" reload></connect-llm-provider>

<script type="module">
  import { defineConnectLlmProvider, otari, openrouter, finishSignIn } from "connect-llm-provider";

  const providers = [otari(), openrouter()];
  // Run once at page start, before anything reads the saved setup: it finishes a
  // sign-in the visitor is coming back from (and does nothing otherwise). In the
  // sign-in tab itself it hands the reply to the page that opened it ("relayed") and
  // closes that tab.
  const result = await finishSignIn({ providers });

  defineConnectLlmProvider();
  const panel = document.querySelector("connect-llm-provider");
  panel.providers = providers;
  if (result) panel.showResult(result, { apply: false });

  panel.addEventListener("llm-apply", (e) => {
    // e.detail.setup = { name, router, model, provider, hasKey, keyHint }
    // The key itself is never in an event. Read it where you call the model:
  });
</script>
```

Where you call the model:

```js
import { createStore, headersFor } from "connect-llm-provider/headless";
const setup = createStore().active(); // { key, router, model }, or null when not connected
if (!setup) throw new Error("Choose an AI first"); // the spec asks for a clear message
await fetch(`${setup.router}/chat/completions`, {
  method: "POST",
  // Bearer key and JSON, plus any header the provider needs from a browser (Anthropic's).
  headers: headersFor(setup, providers),
  body: JSON.stringify({ model: setup.model, messages }),
});
```

Each provider tile has its own Connect button. Above it, for Otari and OpenRouter, the visitor
picks the new key's spending limit (USD) and expiry; they are suggested to the provider, and
the visitor can still change them on its consent screen. While the visitor approves on the
provider's site, the tile shows "Connecting…" with "Open tab again" and "Cancel". When they come back the
panel shows a notice ("Connected to Otari…", "The Otari sign-in was cancelled…", or an alert
with the reason), the connected tile (limit, model, test, disconnect) and the setups saved in
this browser.

### One key per provider, reused

A key this browser already holds for a provider (and Otari account region) is used again:
the tile's button reads **Use saved key**, and it checks the key with the provider instead of
opening a sign-in, so no new key is made. If the provider no longer accepts it (expired,
revoked, or out of credit), it is removed and the panel says so. A saved key that has passed
its expiry date shows plain **Connect**, which makes a new one. **Replace key** always makes a
new one, and a new Otari or NanoGPT key revokes the one it replaces.

Disconnect stops using the key on this page and keeps it saved. **Remove** (in the saved
list) forgets it in this browser and also deletes it at the provider where the provider lets
a key revoke itself: Otari and NanoGPT (RFC 7009). The other providers only let the visitor
delete keys in their own account (OpenRouter, Poe, Hugging Face and Pollinations sign-ins,
and every pasted key), so the notice says the key still exists there and links to the page
where they can delete it. **Forget all** does the same for every saved key.

| Provider | Spending limit | Expiry | Saved key checked with | Old key revoked |
|---|---|---|---|---|
| Otari | Suggested (`limit`, USD), visitor can change | Suggested (`expiration`), visitor can change | `GET /api/v1/models` (401 when expired or revoked) | Yes (`/oauth/apps/revoke`) |
| OpenRouter | Suggested (`limit`, USD), visitor can change | Suggested (`expiration`), visitor can change | `GET /api/v1/key` (limit, remaining, expiry, reset period) | No: delete it on openrouter.ai |
| Packetwraith Pay | Set in the wallet's own window | Set in the wallet | `GET /models` on its gateway | No |

### Encrypted saved keys

With the `encryption` attribute, the saved list offers **Encrypt saved keys with a
passphrase**. It's the visitor's choice, and nothing changes for those who don't use it.

- The passphrase turns into an AES-GCM 256-bit key with PBKDF2-SHA-256 (600,000
  iterations, a random salt). Each saved key is sealed with its own random IV. After that,
  `localStorage` holds no key in plain text, only the sealed copies.
- Neither the passphrase nor the derived key is stored. On each visit the panel asks for the
  passphrase once, and the keys stay unlocked in that tab until it closes or the visitor
  chooses **Lock now**.
- A key saved while locked stays in that tab only, and is sealed as soon as the visitor
  unlocks.
- A forgotten passphrase can't be recovered. The visitor removes the keys and connects
  again. **Stop encrypting** asks for the passphrase and saves the keys in plain text again.

What it protects against: someone reading the browser's stored data later, from the disk, a
backup or a profile copied to another machine. What it doesn't: a script running on your
page while the keys are unlocked, which could read them as your own code does. The key in
use also sits in `sessionStorage` for that tab, as before, until the tab closes. The
nsDeploy runtime then reads it from the tab, but not from the encrypted saved list.

Without the element, the same is on the store: `store.encryption()` (`"off"`, `"locked"`,
`"unlocked"`), `enableEncryption(passphrase)`, `unlock(passphrase)`, `lock()` and
`disableEncryption(passphrase)`.

### Busy models

A provider can list a model and still refuse it for a while. OpenRouter's free models, for
one, answer 429 when the upstream provider's shared pool is full. Call the model with
`callModel()`, or pass your own response to `reportModelResult()`, and a 429, 500, 502, 503 or 504 marks
that model busy for its `Retry-After` (5 minutes when the reply gives none, one hour at
most). Meanwhile the panel leaves it out of its model list, and it comes back by itself once
the time is up. When the model in use is busy, the panel marks it "(busy)" and says when it
will be back, so the visitor can pick another one.

The model list shows only models that answer the visitor's key. The panel finds them by
asking a model for a few tokens: the model in use first, then the provider's default, then
free and cheap ones (by the price the provider's list gives), until five answer or ten were
tried. A model that answered is remembered for six hours, so a page load usually sends no
request at all. "Find more models" looks for five more (it's left out with `simple`). Test
connection checks the model in use again. If the model in use doesn't answer, the panel
moves to one that did and says which. If every model answered 402, the panel says the key
has no credit. A model that answers 429 or 5xx is busy for its `Retry-After`; any other error
leaves it out for an hour. A key saved with a default model the provider has since retired
(`retiredModels`, such as OpenRouter's old `google/gemma-4-31b-it:free`) moves to the
current default. `checkModel()`, `modelWorks()` and `markModelWorks()` are exported, and
`callModel()` notes a model that answered as working.

The model list leaves out models that can't chat, such as picture, sound and embedding models
(by the provider's `output_modalities` where it gives them, else by well-known names), and models
the provider marks `available: false`, as NanoGPT does for paused ones. A key
saved with such a model moves to the provider's default. `isChatModel()` is exported too.

```js
import { callModel } from "connect-llm-provider";
const r = await callModel(store.active(), { messages }, { providers });
if (r.status === 429) { /* the panel now offers the other models */ }
```

OpenRouter's default model is `openrouter/free`, OpenRouter's router that picks one of the
free models at random for each request, so one busy free model doesn't stop the visitor.

### Without the component

```js
import { startSignIn, finishSignIn, messageFor, otari } from "connect-llm-provider/headless";

const provider = otari();
button.onclick = async () => {               // must run from a click: it opens a tab
  const signIn = startSignIn(provider, {
    regionId: "eu", siteName: "My Site",
    limit: limitInput.value,                 // USD, suggested on the consent screen
    expiration: expirySelect.value,          // "1-hour" … "1-year" or "never"
    // reuse: true (default) uses the key this browser already holds, if it still works
  });
  const r = await signIn.done;               // signIn.cancel(), signIn.reopen()
  if (r.status === "connected") use(r.profile.router, r.profile.model); // r.reused: no new key
  else show(messageFor(r.code, { name: provider.name, site: "otari.ai" }));
};
```

### Limit reset period and tags

When OpenRouter reports that a key's limit starts over daily, weekly or monthly, the
connected tile shows it ("Limit: $10.00 (resets monthly)") and the saved setup keeps it as
`limitReset`. A provider whose sign-in takes a reset period declares
`keyOptions.limitReset` (see `pkceProvider()` below); the panel then shows "Limit starts
over" next to the spending limit, and `authorize()` gets `limitReset`.

None of the built-in sign-ins takes a reset period or tags from the site yet (checked
December 2026): OpenRouter offers `limit_reset` and `tags` only when a key is made with a
management key on a server, not in its visitor sign-in; NanoGPT lets the visitor pick a
daily, weekly or monthly cap on its own consent screen; Otari, Poe, Hugging Face and
Pollinations document neither. The key's label already carries your site's name.

`savedKeyFor(provider, { regionId })` tells you whether Connect would reuse a key, so your
button can say "Use saved key". `keyOptionsFor(provider)` and `provider.keyOptions` say which
limits a provider takes and what it suggests by default.

### The sign-in window

The sign-in opens in a small window. When the provider sends it back to your site,
`finishSignIn()` in that window hands the code to the tab that opened it and closes the
window. Run `finishSignIn()` on every page the provider may send the visitor back to (the
page that started the sign-in, without its `#hash`), before anything else, and keep it
working there even if the rest of the page fails to load.

The window finds its way back without `window.opener`, which a provider's
Cross-Origin-Opener-Policy can cut: over `BroadcastChannel`, `postMessage` when the opener is
still there, and a `localStorage` storage event. The tab that opened the window also closes
it. If the browser still refuses to close it, the result is
`{ status: "relayed", closed: false }`: show "You're signed in. You can close this window."

### Errors

| Code | When |
|---|---|
| `denied` | The visitor refused on the provider's site. |
| `cancelled` | They closed the provider's tab or pressed Cancel. |
| `popup_blocked` | The browser blocked the sign-in window. |
| `state_mismatch` | The reply was not for the sign-in this tab started (ignored). |
| `wrong_issuer` | The reply did not come from the provider (RFC 9207, ignored). |
| `expired` | The sign-in took longer than the provider allows. |
| `exchange_failed` | The provider did not hand over the key; `reason` has its words. |
| `storage_blocked`, `save_failed` | The browser would not keep the key. |
| `saved_key_invalid` | The key saved for this provider no longer works (expired, revoked or out of credit). It was removed; Connect again for a new one. |
| `insecure`, `framed`, `no_popup` | The page can't run a sign-in (http page, inside a frame, no `window.open`). |

### Tests

```js
import { specChecks, testConnection, createStore } from "connect-llm-provider/headless";

for (const c of specChecks({ providers })) console.assert(c.result !== "fail", c.rule, c.detail);
const s = createStore().active();
const t = await testConnection(s.router, s.key); // { ok, status, ms, models, reason }
```

The package's own tests run with `bun test` (happy-dom), with no network.

### Try it in your browser

The demo runs every provider: the real sign-ins, and the paste-a-key tiles, against the package's own source, with no
build step. From the repository folder:

```sh
python3 -m http.server 8000
```

Then open **http://localhost:8000/demo/**, pick a provider and select Connect. A small
window opens on the provider's site; approve the key there, and the window comes back to
the demo with it and closes. "Try the key" then sends a message to that provider with the
key.

- **Otari, OpenRouter, NanoGPT and Pollinations** are on the page right away; they need no
  registration. The demo suggests a $1 limit (1 pollen for Pollinations) and a 1-day expiry
  where the provider takes a suggestion, and you can change both on the provider's screen.
- **Poe, Hugging Face and Packetwraith Pay** only sign in for a site that registered with
  them. Open "Add Poe, Hugging Face or Packetwraith Pay" on the demo page, paste the client ID
  (or the wallet's app ID), and Save. Register the redirect URI the form shows, which is the
  demo's own address, such as `http://localhost:8000/demo/`. The IDs are saved in this
  browser only. A Pollinations App Key is optional there too.
- The callback is the page itself, so it always matches the address you opened:
  `http://localhost:8000/demo/` or `http://127.0.0.1:8000/demo/`. Both are secure contexts.
  A provider may accept only one of them (OpenRouter documents `http://localhost` callbacks
  on any port); if a sign-in is refused, try the other.
- **OpenAI, Anthropic, Gemini, xAI, DeepSeek, Fireworks AI and Cerebras** take a key you
  paste; "Check and save key" checks it with the provider first.
- Light and Dark above the panel switch its `theme` attribute.
- Stay on the address you started with: keys and saved IDs are kept in `localStorage` for
  that exact origin, so `localhost` and `127.0.0.1` don't share them.
- Remove (in the panel's saved list) forgets the key in this browser. Each key is a real
  key at its provider: delete it in your account there.

`test/browser/openrouter.html` (same server, http://localhost:8000/test/browser/openrouter.html)
runs the same sign-in with a log of each event, a saved-key check and the spec checks, for
debugging.

### Attributes

| Attribute | Meaning |
|---|---|
| `site-name` | Your site's name, used in the label of the key the provider makes. |
| `reload` | Reload the page after a setup is applied (unless a `llm-apply` listener calls `preventDefault()`). |
| `theme` | `light`, `dark` or `auto`. By default it follows the page's `color-scheme`. |
| `hide-header`, `hide-saved`, `hide-footer` | Leave out the title and status, the saved list, or the privacy line. |
| `bare` | Drop the panel's own border, padding and shadow, to sit inside a card of your own. |
| `simple` | The fewest words: a saved key is used again behind a plain Connect. The notes about saved keys, Replace key, the Disconnect note, the providers' own notes, the key's expiry date, the Test connection button and the "Connection is working." line are left out. A line shows only when the panel had to switch models or something failed. |
| `encryption` | Offer the visitor to encrypt their saved keys with a passphrase. See [Encrypted saved keys](#encrypted-saved-keys). |
| `no-auto-finish` | Don't finish a pending sign-in in `connectedCallback` (you call `finishSignIn` yourself). |

### Slots

`before-providers` and `after-providers` put your own cards above and below the provider
list, for example another way to connect that your site shows as "Coming soon". The older
names `before-account` and `after-account` still work.

### Properties

`providers`, `store` (from `createStore()`), `strings` (override any text, e.g. for
translations; see `src/strings.js`; a provider's own words are `"<id>.by"`, `"<id>.fact"`
and `"region.<id>"`).

### Events

`llm-apply` (cancelable, `{setup}`), `llm-unlock` (the visitor unlocked their encrypted keys), `llm-signin` (`{status, providerId, code, reused}`),
`llm-disconnect` (`{id}`; the setup stays saved), `llm-remove` (`{id, wasActive}`; `id` is
`"*"` when all were forgotten).

### Theming

The look follows the design in `design/` (`code.html` and `screen.png`). The panel lives in
a shadow root, so no page or framework CSS reaches it by accident, and none of its CSS leaks
out. Style it three ways:

1. **`theme`**: `light`, `dark` or `auto` (follows the system). Without it, the page's
   `color-scheme` decides. Add `bare` to drop the panel's own border, padding and shadow,
   for when you put it in a card of your own.
2. **Custom properties**, set on the element: `--llm-bg`, `--llm-surface`,
   `--llm-surface-2`, `--llm-hover`, `--llm-ink`, `--llm-muted`, `--llm-line`,
   `--llm-line-strong`, `--llm-accent`, `--llm-accent-hover`, `--llm-on-accent`, `--llm-ok`,
   `--llm-ok-bg`, `--llm-ok-ink`, `--llm-warn`, `--llm-warn-bg`, `--llm-bad`, `--llm-bad-bg`,
   `--llm-bad-ink`, `--llm-on-bad`, `--llm-radius`, `--llm-shadow`, `--llm-font`,
   `--llm-font-display`, `--llm-font-mono`. The defaults use the design's fonts (Commissioner,
   Albert Sans, Spline Sans Mono) when the page loads them, and system fonts otherwise.
3. **`::part()`** for anything else: `panel`, `header`, `status`, `notice`,
   `provider-tile`, `connect-button`, `key-field`, `limit-fields`, `connected-details`, `vault`,
   `saved-list`, `footer`.

```css
/* A brand theme, e.g. with your framework's tokens */
connect-llm-provider {
  --llm-accent: #6b21a8;
  --llm-accent-hover: #581c87;
  --llm-radius: 20px;
  --llm-font: var(--font-sans); /* Tailwind, Bootstrap, your own variable… */
}
connect-llm-provider::part(connect-button) { text-transform: uppercase; letter-spacing: .04em; }
```

[examples/css/](examples/css/) has the same panel themed three ways, each in its own
colors: Tailwind CSS (green, from its `@theme` tokens), Bootstrap (orange, from `--bs-*`,
inside a card with `bare`) and Bulma (lavender, from `--bulma-primary-*`).

### Frameworks

The panel is a standard custom element, so every framework can use it. Four things matter
in each of them:

- Run `finishSignIn({ providers })` **before the app renders**, on every load. The provider
  sends the visitor back to the page that started the sign-in; in the sign-in window this
  call hands the code to the tab that opened it and closes the window.
- Set `providers` (and `store`) as **properties**, not attributes.
- Add `no-auto-finish`, since you ran `finishSignIn()` yourself, and pass its result to
  `showResult(result, { apply: false })`.
- Listen to `llm-apply`, `llm-signin`, `llm-disconnect` and `llm-remove`, and call
  `preventDefault()` on `llm-apply` if you re-render instead of reloading.

Runnable Vite apps for React, Vue and Svelte are in [examples/](examples/). In short:

```jsx
// React 19
const ref = useRef(null);
useEffect(() => { ref.current.providers = providers; }, []);
return <connect-llm-provider ref={ref} site-name="My Site" no-auto-finish="" />;
```

```vue
<!-- Vue 3: vite.config.js sets compilerOptions.isCustomElement for connect-llm-provider -->
<connect-llm-provider site-name="My Site" no-auto-finish :providers.prop="providers" @llm-apply="changed" />
```

```svelte
<!-- Svelte 5 -->
<connect-llm-provider bind:this={panel} site-name="My Site" no-auto-finish></connect-llm-provider>
<!-- onMount(() => { panel.providers = providers; }) -->
```

```ts
// Angular: add CUSTOM_ELEMENTS_SCHEMA to the component, and in main.ts
// await finishSignIn({ providers }) before bootstrapApplication(AppComponent).
@Component({ selector: "app-ai", standalone: true, schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<connect-llm-provider #panel site-name="My Site" no-auto-finish></connect-llm-provider>` })
export class AiComponent implements AfterViewInit {
  @ViewChild("panel") panel!: ElementRef;
  ngAfterViewInit() { this.panel.nativeElement.providers = providers; }
}
```

The element and its helpers only run in the browser. With server rendering (Next.js,
Nuxt, SvelteKit, Angular SSR), import and call them on the client only, for example in a
`"use client"` component's effect, `onMounted` or `afterNextRender`.

## Providers

```js
import { otari, openrouter, packetwraithPay, pkceProvider, popupProvider } from "connect-llm-provider";

// limit / expiration: what the panel suggests for a new key until the visitor picks
otari({ model: "alibaba/qwen3.8-flash", limit: "5", expiration: "30-days" }); // null: suggest none
openrouter({ model: "google/gemma-4-31b-it:free", limit: "2", expiration: "30-days" }); // default: none
packetwraithPay({ app: "your-app-id" }); // your site must be registered with the wallet

// Your own OAuth (PKCE) provider:
pkceProvider({
  id: "acme", name: "Acme AI", by: "by Acme", fact: "Free tier included",
  router: "https://api.acme.ai/v1", model: "acme-small", keyPrefix: "acme_",
  // Optional: the panel then asks for these, and authorize() gets them when picked.
  keyOptions: { limit: { default: "5" }, expiration: { default: "30-days" }, limitReset: { default: "monthly" } },
  authorize: ({ challenge, state, redirectUri, clientId, limit, expiration, limitReset }) => {
    const u = new URL("https://acme.ai/oauth/authorize");
    u.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, state,
      code_challenge: challenge, code_challenge_method: "S256", response_type: "code" });
    if (limit) u.searchParams.set("spend_limit", limit);
    if (limitReset) u.searchParams.set("limit_reset", limitReset); // "daily" | "weekly" | "monthly"
    if (expiration) u.searchParams.set("expires_in", expiration);
    return u.toString();
  },
  // Optional: how to tell a saved key still works, and how to revoke one.
  checkKey: async ({ key, fetch }) => ({ valid: (await fetch("https://api.acme.ai/v1/me", { headers: { Authorization: `Bearer ${key}` } })).ok }),
  exchange: async ({ code, verifier, redirectUri, clientId, fetch }) => {
    const r = await fetch("https://acme.ai/oauth/token", { method: "POST",
      body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier,
        redirect_uri: redirectUri, client_id: clientId }) });
    return (await r.json()).access_token;
  },
});
```

## More providers (optional)

None of these is in `defaultProviders()` or the element's default list. Add the ones you
want next to the defaults:

```js
import { otari, openrouter, nanogpt, poe, huggingface, pollinations } from "connect-llm-provider";

panel.providers = [
  otari(), openrouter(),
  nanogpt(),                                   // no registration
  pollinations({ clientId: "pk_…" }),          // App Key optional; limit is in pollen
  poe({ clientId: "…" }),                      // register at poe.com/api/clients
  huggingface({ clientId: "…" }),              // register a public OAuth app on huggingface.co
];
// moreProviders() is [nanogpt(), pollinations()]: the two that need no registration.
```

Pass the same list to `finishSignIn({ providers })`. Each one works like OpenRouter: the
visitor approves a key on the provider's site (OAuth 2.0 + PKCE, S256), the sign-in window
comes back with a one-time code, and this tab swaps it for the key. A saved key is reused,
checked with the provider first. For Poe and Hugging Face, register the exact redirect URI:
the page that runs the sign-in, without its query or `#hash` (for example
`https://example.org/settings`). Each `model` default is only a starting point: pass
`model` with one you have checked on that provider.

| Provider | Needs from your site | Spending limit | Expiry | Saved key checked with | Old key revoked |
|---|---|---|---|---|---|
| NanoGPT | Nothing | Daily, weekly or monthly USD cap, set by the visitor on NanoGPT | None unless the visitor sets one | `GET /models` on its API (a refused key shows in the connection test) | Yes (`/oauth/revoke`) |
| Poe | A client ID (poe.com/api/clients) | Poe points; not set by the site | Picked by the visitor; kept with the key | Its expiry, then `GET /models` on its API | No: delete it at poe.com/api/keys |
| Hugging Face | A public OAuth app's client ID, or a Client ID Metadata Document URL | Billed to the visitor's account; not set by the site | Set by Hugging Face; kept with the key | `GET /oauth/userinfo` | No: the visitor removes the app in their settings |
| Pollinations | Optional App Key (`pk_…`) as client ID | Suggested (`budget`, in pollen, up to 10), visitor can change | Suggested (1 day to 1 year), visitor can change; kept with the key | `GET /api/oauth/userinfo` | No: revoke it in the Pollinations dashboard |

Sources (December 2026): [NanoGPT OAuth PKCE](https://docs.nano-gpt.com/api-reference/miscellaneous/oauth-pkce),
[Sign in with Poe](https://creator.poe.com/docs/external-applications/sign-in-with-poe),
[Hugging Face OAuth](https://huggingface.co/docs/hub/oauth),
[Pollinations BYOP](https://github.com/pollinations/pollinations/blob/main/BRING_YOUR_OWN_POLLEN.md).

## Providers that take a pasted key

Some popular providers have no sign-in a website can use, so the visitor makes an API key
on the provider's site and pastes it into the panel. The panel checks the key with the
provider (`GET /models`) before it saves it, so a mistyped key, a revoked one or a provider
that refuses this page is never saved. None of them is on by default.

```js
import { openai, anthropic, gemini, xai, keyProviders } from "connect-llm-provider/key-providers";

panel.providers = [otari(), openrouter(), openai(), anthropic(), gemini(), xai()];
// keyProviders() gives all seven.
```

| Provider | From a web page | Default model |
|---|---|---|
| OpenAI | Yes | `gpt-5-mini` |
| Anthropic | Yes, with the browser header the package sends | `claude-haiku-4-5-20251001` |
| Google Gemini | Not documented; works without extra headers per user reports | `gemini-2.5-flash` |
| xAI | Yes, per a user report | `grok-3-mini` |
| DeepSeek | Not documented | `deepseek-chat` |
| Fireworks AI | Not documented | `accounts/fireworks/models/llama-v3p1-8b-instruct` |
| Cerebras | Not documented | `llama3.1-8b` |

Mistral, Groq and Together AI are left out: their APIs refuse requests from web pages, so a
key for them can't be used from the browser. None of the "from a web page" answers above was
tested from this repository; [docs/references.md](docs/references.md) links each source. If
one of them refuses your page, the panel says it couldn't reach the provider and saves
nothing. Pick each default model yourself: the connection test lists what the key can use,
and the visitor can switch.

A pasted key is an account key with whatever limits the visitor set on it at the provider.
Prefer the OAuth providers when they fit: they make a key just for your site, often with a
spending limit and an expiry.

### Checked and not added

These were checked in December 2026 for a sign-in where a visitor approves a key for a
browser-only site, as above. None offers one yet.

| Provider | What it offers | Where we looked |
|---|---|---|
| OpenAI | Sign in with ChatGPT is identity only, for selected partners; using a ChatGPT plan for model calls is limited to open-source and locally hosted apps, through a loopback callback. API keys otherwise. | [developers.openai.com/siwc](https://developers.openai.com/siwc/quickstart), [plan usage](https://developers.openai.com/siwc/token-sharing-open-source) |
| Anthropic | Sign in with Claude (beta) is identity; billing a customer's Claude organization needs a back end with client authentication, a pushed authorization request and an organization admin's approval. | [Sign in with Claude flow](https://platform.claude.com/docs/en/manage-claude/oauth-apps/sign-in-with-claude-flow), [endpoints and parameters](https://platform.claude.com/docs/en/manage-claude/oauth-apps/endpoints-and-parameters) |
| Google Gemini | OAuth needs your own Google Cloud project, consent screen and scope verification; no spending limit for the visitor. | [Gemini API OAuth quickstart](https://ai.google.dev/gemini-api/docs/oauth) |
| Mistral | API keys only, and its API refuses requests from web pages. | [Mistral API keys](https://docs.mistral.ai/admin/security-access/api-keys) |
| Groq | API keys only, and its API refuses requests from web pages. | [Groq quickstart](https://console.groq.com/docs/quickstart) |
| Together AI | API keys only, and its API refuses requests from web pages. | [Together AI docs](https://docs.together.ai/), [CORS write-up](https://apistatuscheck.com/blog/together-ai-api-cors-error) |
| DeepSeek | API keys only. | [DeepSeek API docs](https://api-docs.deepseek.com/) |
| xAI | API keys and management keys only. | [xAI management API auth](https://docs.grok.com/developers/rest-api-reference/management/auth.md) |
| Vercel AI Gateway | API keys and OIDC tokens of your own Vercel deployments. | [AI Gateway authentication](https://vercel.com/docs/ai-gateway/authentication-and-byok/authentication) |
| Chutes | Sign in with Chutes needs a client secret on your server for the token exchange. | [Sign in with Chutes](https://chutes.ai/docs/sign-in-with-chutes/overview) |
| Kilo Gateway | Works from the browser, but gives 10-minute tokens that must be refreshed, which this package's saved keys don't do yet. | [Kilo OAuth for third-party apps](https://kilo.ai/docs/gateway/oauth) |

## Security and the Open Agentic Web spec

Written against the Open Agentic Web MVP Profile 0.3 (section 4, pluggable inference and
BYOK; section 5, security), and checked by `specChecks()`:

- The visitor picks the provider, the model and the credential, and can delete stored
  setups one by one or all at once.
- A key is sent only to the router it belongs to, in the `Authorization` header. It is never
  put in a URL, cookie, event, log or manifest. Only a one-time code travels in the address,
  and it is removed from the address bar before the token request.
- Only the tab that started a sign-in can finish it (state and PKCE verifier in that tab's
  `sessionStorage`). The reply's `state` and, for Otari, its issuer (RFC 9207) are checked.
  The sign-in window hands its reply back over same-origin channels only (`BroadcastChannel`,
  `postMessage`, a `localStorage` storage event). The code in it is single-use and useless
  without the opening tab's verifier, which never leaves `sessionStorage`.
- Popup sign-ins accept a message only from the provider's exact origin and window.
- Sign-ins run only in a secure context and not inside a frame, as Otari requires.
- With no setup, `active()` is `null` so your page can show a clear message.
- Keys live in `localStorage` for your origin, so any script on your page can read them.
  Load no third-party scripts and send a strict Content Security Policy.

## Publishing a release

`.github/workflows/publish.yml` stages each release on npm with
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers) and
[staged publishing](https://docs.npmjs.com/staged-publishing). GitHub Actions proves to npm
which repository and workflow is sending the package (OIDC), so no npm token is stored in
the repository. The workflow can only stage a version: it goes public when a maintainer
approves it on npmjs.com with their two-factor code.

One-time setup on npmjs.com (the package already exists there):

1. Open the package's **Settings** on npmjs.com, find **Trusted Publisher** and pick
   **GitHub Actions**.
2. Fill in: organization or user `alexandre-k`, repository `connect-llm-provider`,
   workflow filename `publish.yml`, environment `npm`. Under the allowed actions, tick
   **npm stage** and leave **npm publish** unticked, as npm recommends. Save.
3. Optional, recommended by npm: under **Publishing access**, choose **Require two-factor
   authentication and disallow tokens**. Trusted publishing keeps working, since it uses no
   token.
4. Optional: in the GitHub repository, **Settings > Environments > npm**, add yourself as a
   required reviewer, so the workflow also waits for you before it stages anything.

Then, for each release:

1. Raise `version` in `package.json`, merge, and publish a GitHub release tagged `v` + that
   version (for example `v0.2.0`). The workflow runs the tests, checks that the tag matches
   and that the version isn't on npm yet, and stages it.
2. On npmjs.com, open the package's **Staged Packages** tab and select **Approve**. npm asks
   for your two-factor code, then the version is public. (Or run `npm stage list` and
   `npm stage approve <stage-id>` from your computer.)

From the Actions tab you can also run the workflow by hand; "dry run" (on by default) only
shows what would be staged. npm asks that a new trusted publisher be used within 2 days,
or set it up again. Staging needs npm 11.15.0 or later, which the workflow installs.

### Releases made by a workflow

`.github/workflows/release.yml` creates the GitHub release for you. When a push to `master`
changes `version` in `package.json` and there is no tag `v<version>` yet, it runs the tests,
tags that commit and publishes a release with notes GitHub writes from the merged pull
requests. You can also run it by hand from the Actions tab.

A release that a workflow creates doesn't start other workflows, so `publish.yml` doesn't
run on it by itself. To publish right after the release, set the repository variable
`PUBLISH_AFTER_RELEASE` to `true` (Settings > Secrets and variables > Actions > Variables).
The release workflow then starts `publish.yml` for the new tag, which still waits for the
approvals set up above.

## License

Apache-2.0. The Otari and OpenRouter sign-ins follow the agentic-web / nsDeploy browser
runtime (Apache-2.0, Cognizant AI Lab); see NOTICE.
