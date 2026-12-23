# connect-llm-provider

**Let your visitors bring their own AI.** One HTML tag gives your site a "Choose your AI"
panel. Visitors sign in with their own AI account, approve a key with a spending limit, and
come straight back. Your site gets a working model. You get no API bill, no backend and no
keys on your servers.

[![npm](https://img.shields.io/npm/v/connect-llm-provider)](https://www.npmjs.com/package/connect-llm-provider)
[![license](https://img.shields.io/npm/l/connect-llm-provider)](https://github.com/alexandre-k/connect-llm-provider/blob/master/LICENSE)
![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
![types](https://img.shields.io/badge/types-included-blue)

![The "Choose your AI" panel](https://raw.githubusercontent.com/alexandre-k/connect-llm-provider/master/design/screen.png)

## Two lines, and you're done

```html
<connect-llm-provider simple></connect-llm-provider>
<script type="module" src="https://cdn.jsdelivr.net/npm/connect-llm-provider@0.4/src/define.js"></script>
```

That's a working sign-in with Otari and OpenRouter. Then call the model with the visitor's key:

```js
import { createStore, callModel } from "connect-llm-provider";

const setup = createStore().active(); // { key, router, model }, or null before they connect
const reply = await callModel(setup, { messages: [{ role: "user", content: "Hello!" }] });
```

```sh
npm install connect-llm-provider
```

## Why sites use it

- **Your visitors pay for their own AI.** Each visitor uses their own account and free tier,
  so a popular feature never becomes a surprise bill for you.
- **No key to copy.** With an OAuth provider, the visitor approves a key on the provider's
  site, with a limit and an expiry they choose, and the panel gets it. Paste-a-key providers
  are there too, for OpenAI, Anthropic and friends.
- **No backend.** Everything runs in the browser: OAuth 2.0 with PKCE, no client secret, no
  proxy. Keys go only from the visitor's browser to their provider.
- **Only models that work.** The model list shows only models that answer the visitor's key
  right now. A busy or broken model is skipped, and the panel switches to one that answers.
- **Every error has a plain sentence.** Pop-up blocked, sign-in cancelled, key expired, no
  credit left: the visitor always reads what happened and what to do.
- **Optional encryption.** Visitors can lock their saved keys with a passphrase
  (PBKDF2 and AES-GCM, through Web Crypto).
- **Zero dependencies, no build step.** A standard web component with Shadow DOM, no
  `innerHTML`, and a stylesheet that works under a strict Content Security Policy.

## 14 providers out of the box

| Sign in with OAuth | Paste a key |
|---|---|
| **Otari** by Mozilla.ai (US and EU), **OpenRouter** (free models to start), **NanoGPT**, **Pollinations**, **Poe**, **Hugging Face**, **Packetwraith Pay** | **OpenAI**, **Anthropic**, **Google Gemini**, **xAI**, **DeepSeek**, **Fireworks AI**, **Cerebras** |

Plus **your own server**: `ownServer()` takes any OpenAI-compatible address, such as Ollama
or llama.cpp on the visitor's computer (no key needed on localhost). When you mix sign-in and
paste-a-key providers, the paste-a-key ones and your own server sit together under
**Use my own model**, one tap away.

Pick the ones you want, in the order you want:

```js
import { otari, openrouter, nanogpt, openai, anthropic } from "connect-llm-provider";
panel.providers = [otari(), openrouter(), nanogpt(), openai(), anthropic()];
```

Your own provider takes a few lines with `pkceProvider()`, `popupProvider()` or
`keyProvider()`.

## Fits any site

**Any framework.** It's a custom element, so it works in React, Vue, Svelte, Angular or plain
HTML. The [examples](https://github.com/alexandre-k/connect-llm-provider/tree/master/examples)
have a runnable app for each, and pages for Tailwind CSS, Bootstrap and Bulma.

**Your colors.** Pick a `theme`, set a few CSS variables, or style any part:

```css
connect-llm-provider {
  --llm-accent: #6b21a8;
  --llm-radius: 20px;
  --llm-font: var(--font-sans);
}
connect-llm-provider::part(connect-button) { text-transform: uppercase; }
```

**Their logos.** Each card shows the provider's own website icon, with its initials as a
fallback, or initials only with `no-icons`.

**Your words.** Every text can be replaced through the `strings` property, for a
translation or your own tone.

**As much as you need.** `simple` shows the fewest words, for the least technical visitors,
and `layout="horizontal"` puts the provider cards side by side.
Without it, visitors also get spending limits, expiry, model choice, a connection test and
their saved keys. Or skip the element and use the headless functions with your own UI.

## Safe by design

- Keys stay in the visitor's browser and go only to the provider they belong to, in the
  `Authorization` header. Never in a URL, a cookie or an event.
- Sign-ins use PKCE (S256), a one-time `state`, and issuer checks (RFC 9207) where the
  provider sends one. The one-time code leaves the address bar before any network call.
- Removing a saved key also revokes it at the provider, where the provider allows it.
- Built to the [Open Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md)
  (Profile 0.3), and `specChecks()` checks your page against its key rules in your tests.

Every line of code that follows a spec carries a `Spec:` comment, so you can find it with a
search. [references.md](https://github.com/alexandre-k/connect-llm-provider/blob/master/docs/references.md)
lists each spec and what's supported.

## Documentation

| | |
|---|---|
| [Guide](https://github.com/alexandre-k/connect-llm-provider/blob/master/docs/guide.md) | How it works: saved keys, encryption, busy models, the sign-in window, frameworks, theming, every provider. |
| [API reference](https://github.com/alexandre-k/connect-llm-provider/blob/master/docs/api.md) | Every attribute, property, event, slot, CSS part and function. |
| [References](https://github.com/alexandre-k/connect-llm-provider/blob/master/docs/references.md) | The RFCs, specs and provider docs it follows, and what each provider supports. |
| [Examples](https://github.com/alexandre-k/connect-llm-provider/tree/master/examples) | Minimal, React, Vue, Svelte, Tailwind CSS, Bootstrap and Bulma. |
| [Publishing](https://github.com/alexandre-k/connect-llm-provider/blob/master/docs/publishing.md) | How releases reach npm, for maintainers. |

Try every provider locally: run `python3 -m http.server 8000` in the repository and open
http://localhost:8000/demo/.

## License

Apache-2.0. The Otari and OpenRouter sign-ins follow the agentic-web / nsDeploy browser
runtime (Apache-2.0, Cognizant AI Lab); see NOTICE.
