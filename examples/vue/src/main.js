import { createApp } from "vue";
import { createStore, defineConnectLlmProvider, finishSignIn } from "connect-llm-provider";
import { providers } from "./providers.js";
import App from "./App.vue";

// First, on every load and before Vue mounts: finish a sign-in coming back from the
// provider. In the sign-in window itself this hands the code to the tab that opened it and
// closes the window, so there is nothing to mount there.
const store = createStore();
const result = await finishSignIn({ providers, store });
defineConnectLlmProvider();

if (result?.status === "relayed") {
  if (!result.closed) document.getElementById("app").textContent = "You're signed in. You can close this window.";
} else {
  createApp(App, { store, signInResult: result }).mount("#app");
}
