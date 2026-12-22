# Framework examples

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
