# Examples

| Example | What it shows | Run it |
|---|---|---|
| [minimal/](minimal/) | The whole thing in two lines of HTML: `simple`, with the provider cards side by side. | `python3 -m http.server 8000` in the repository folder, then http://localhost:8000/examples/minimal/ |
| [css/tailwind.html](css/tailwind.html) | Tailwind CSS v4, "Forest" green: the page's `@theme` colors go into the panel's `--llm-*` properties, and `::part()` rounds its buttons. | http://localhost:8000/examples/css/tailwind.html |
| [css/bootstrap.html](css/bootstrap.html) | Bootstrap 5.3, "Sunset" orange: the panel takes `--bs-primary`, Bootstrap's radius and font, and sits `bare` inside a Bootstrap card. | http://localhost:8000/examples/css/bootstrap.html |
| [css/bulma.html](css/bulma.html) | Bulma 1, "Lavender": the panel's accent is built from `--bulma-primary-h`, `-s` and `-l`, and `::part(header)` restyles its title. | http://localhost:8000/examples/css/bulma.html |
| [react/](react/), [vue/](vue/), [svelte/](svelte/) | The panel in each framework, as a Vite app, with every option. | `npm install && npm run dev` in its folder, then http://localhost:5173/ |

Only `minimal/` is minimal. Every other example shows everything the panel can do:

- **All the providers that need no registration:** Otari, OpenRouter, NanoGPT and
  Pollinations sign in, and OpenAI, Anthropic, Gemini, xAI, DeepSeek, Fireworks AI and
  Cerebras take a pasted key. Poe, Hugging Face and Packetwraith Pay are one line away, in a
  comment, once you have registered the page with them.
- **Each attribute as a switch:** `encryption` (on, so the passphrase form shows), `simple`,
  `bare`, `hide-header`, `hide-saved` and `hide-footer`, plus `theme`, `layout` and a French
  translation through the `strings` property.
- **A slot:** a line of the page's own in `after-providers`.
- **Every event** in a log (`llm-apply`, `llm-signin`, `llm-disconnect`, `llm-remove`,
  `llm-unlock`), the setup in use, and whether saved keys are encrypted.
- **The Open Agentic Web checks** from `specChecks()`, and a "Try the key" box that calls the
  model with `callModel()`.

The options live in one file per example, `showcase.js`, so the framework files only draw
them. The CSS framework pages load their framework from cdn.jsdelivr.net, so they need a
connection; the panel itself comes from this repository's `src/`. They share
[css/app.js](css/app.js), so they differ only in markup and colors.

## Minimal

```html
<connect-llm-provider simple layout="horizontal"></connect-llm-provider>
<script type="module" src="https://cdn.jsdelivr.net/npm/connect-llm-provider@0.4/src/define.js"></script>
```

With no settings, the panel offers Otari and OpenRouter, finishes the sign-in by itself when
the visitor comes back, and keeps the key in their browser. The CDN address works once 0.4.0
is on npm.

## Frameworks

The same panel in React, Vue and Svelte, each a Vite app. Every one does the four things a
site needs:

1. **Finish a sign-in before the app renders.** The provider sends the visitor back to the
   page that started the sign-in. `finishSignIn()` swaps the code for the key, or, in the
   sign-in window itself, hands the code to the tab that opened it and closes the window.
2. **Give the panel its providers** as a property (`el.providers = [...]`), not an attribute.
3. **Listen to its events** (`llm-apply`, `llm-signin`, `llm-disconnect`, `llm-remove`) to
   know when the visitor connected, switched or forgot a key.
4. **Call the model** with `callModel(createStore().active(), body, { providers })`.

```sh
cd examples/react   # or vue, or svelte
npm install
npm run dev         # http://localhost:5173/
```

`npm install` links the package from this repository (`"connect-llm-provider": "file:../.."`),
so the examples always run the current source. In your own app, install it from npm instead.

The redirect URI to register with Poe or Hugging Face is the page's own address, here
`http://localhost:5173/`.

Angular works the same way: add `CUSTOM_ELEMENTS_SCHEMA` to the component that uses
`<connect-llm-provider>`, call `finishSignIn()` in `main.ts` before `bootstrapApplication()`,
and set `providers` through a `@ViewChild` reference. The guide's [Frameworks](../docs/guide.md#frameworks)
section has the snippet.
