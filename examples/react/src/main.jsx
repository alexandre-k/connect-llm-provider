import { createRoot } from "react-dom/client";
import { createStore, defineConnectLlmProvider, finishSignIn } from "connect-llm-provider";
import { providers } from "./providers.js";
import App from "./App.jsx";

// First, on every load and before React renders: finish a sign-in coming back from the
// provider. In the sign-in window itself this hands the code to the tab that opened it and
// closes the window, so there is nothing to render there.
const store = createStore();
const result = await finishSignIn({ providers, store });
defineConnectLlmProvider();

if (result?.status === "relayed") {
  if (!result.closed) document.getElementById("root").textContent = "You're signed in. You can close this window.";
} else {
  createRoot(document.getElementById("root")).render(<App store={store} signInResult={result} />);
}
