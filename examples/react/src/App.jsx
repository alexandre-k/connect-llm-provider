import { useEffect, useRef, useState } from "react";
import { providers } from "./providers.js";
import { ask } from "./chat.js";

const EVENTS = ["llm-apply", "llm-signin", "llm-disconnect", "llm-remove"];

// <connect-llm-provider> takes its providers and store as properties, so they are set on
// the element through a ref. Its events tell the app when the setup in use changed.
function ConnectLlmProvider({ store, signInResult, onChange, ...attrs }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.store = store;
    el.providers = providers;
    if (signInResult) el.showResult(signInResult, { apply: false });
    const handler = (e) => {
      if (e.type === "llm-apply") e.preventDefault(); // keep the page; React re-renders instead
      setTimeout(onChange, 0);
    };
    for (const ev of EVENTS) el.addEventListener(ev, handler);
    return () => { for (const ev of EVENTS) el.removeEventListener(ev, handler); };
  }, [store, signInResult, onChange]);
  return <connect-llm-provider ref={ref} {...attrs} />;
}

export default function App({ store, signInResult }) {
  const [setup, setSetup] = useState(() => store.active());
  const [text, setText] = useState("Say hello in five words.");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useRef(() => setSetup(store.active())).current;

  async function send() {
    setBusy(true);
    setAnswer("…");
    try { setAnswer(await ask(setup, text)); } catch (e) { setAnswer(e.message); } finally { setBusy(false); }
  }

  return (
    <main>
      <h1>Bring your own AI, in React</h1>
      <ConnectLlmProvider store={store} signInResult={signInResult} onChange={refresh} site-name="React example" theme="auto" no-auto-finish="" />
      <section className="try" aria-label="Try the key">
        <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="Message to send" />
        <button type="button" disabled={!setup || busy} onClick={send}>{setup ? `Send to ${setup.model}` : "Connect first"}</button>
        <p aria-live="polite">{answer}</p>
      </section>
    </main>
  );
}
