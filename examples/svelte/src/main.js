import { mount } from "svelte";
import { createStore, defineConnectLlmProvider, finishSignIn } from "connect-llm-provider";
import { providers } from "./providers.js";
import App from "./App.svelte";

// First, on every load and before Svelte mounts: finish a sign-in coming back from the
// provider. In the sign-in window itself this hands the code to the tab that opened it and
// closes the window, so there is nothing to mount there.
const store = createStore();
const result = await finishSignIn({ providers, store });
defineConnectLlmProvider();

const target = document.getElementById("app");
if (result?.status === "relayed") {
  if (!result.closed) target.textContent = "You're signed in. You can close this window.";
} else {
  mount(App, { target, props: { store, signInResult: result } });
}
