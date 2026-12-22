# Examples

| Example | What it shows | Run it |
|---|---|---|
| [minimal/](minimal/) | The whole thing in two lines of HTML, with no settings. | `python3 -m http.server 8000` in the repository folder, then http://localhost:8000/examples/minimal/ |
| [css/tailwind.html](css/tailwind.html) | Tailwind CSS v4, "Forest" green: the page's `@theme` colors go into the panel's `--llm-*` properties, and `::part()` rounds its buttons. | http://localhost:8000/examples/css/tailwind.html |
| [css/bootstrap.html](css/bootstrap.html) | Bootstrap 5.3, "Sunset" orange: the panel takes `--bs-primary`, Bootstrap's radius and font, and sits `bare` inside a Bootstrap card. | http://localhost:8000/examples/css/bootstrap.html |
| [css/bulma.html](css/bulma.html) | Bulma 1, "Lavender": the panel's accent is built from `--bulma-primary-h`, `-s` and `-l`, and `::part(header)` restyles its title. | http://localhost:8000/examples/css/bulma.html |
| [react/](react/), [vue/](vue/), [svelte/](svelte/) | The panel in each framework, as a Vite app. | `npm install && npm run dev` in its folder, then http://localhost:5173/ |

The CSS framework pages load their framework from cdn.jsdelivr.net, so they need a
connection; the panel itself comes from this repository's `src/`. They share
[css/app.js](css/app.js), so they differ only in markup and colors.

## Minimal

```html
<connect-llm-provider simple></connect-llm-provider>
<script type="module" src="https://cdn.jsdelivr.net/npm/connect-llm-provider@0.3/src/define.js"></script>
```

With no settings, the panel offers Otari and OpenRouter, finishes the sign-in by itself when
the visitor comes back, and keeps the key in their browser. The CDN address works once 0.3.0
is on npm.

## Frameworks

The same panel in React, Vue and Svelte, each a minimal Vite app. Every one does the four
things a site needs:

1. **Finish a sign-in before the app renders.** The provider sends the visitor back to the
   page that started the sign-in. `finishSignIn()` swaps the code for the key, or, in the
   sign-in window itself, hands the code to the tab that opened it and closes the window.
2. **Give the panel its providers** as a property (`el.providers = [...]`), not an attribute.
3. **Listen to its events** (`llm-apply`, `llm-signin`, `llm-disconnect`, `llm-remove`) to
   know when the visitor connected, switched or forgot a key.
4. **Call the model** with `createStore().active()` and `headersFor(setup, providers)`.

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
and set `providers` through a `@ViewChild` reference. The README's "Frameworks" section
has the snippet.
