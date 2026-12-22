import { useEffect, useRef, useState } from "react";
import { providers, switches, themes, layouts, languages, events, describe, summary, checks, ask } from "./showcase.js";

// <connect-llm-provider> takes providers, store and strings as properties, so they are set
// through a ref. Boolean attributes are "" when on and left out when off.
function ConnectLlmProvider({ store, strings, signInResult, onEvent, options, theme, layout, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.store = store;
    el.providers = providers;
    if (signInResult) el.showResult(signInResult, { apply: false });
  }, [store, signInResult]);
  useEffect(() => { ref.current.strings = strings; }, [strings]);
  useEffect(() => {
    const el = ref.current;
    const handler = (e) => {
      if (e.type === "llm-apply") e.preventDefault(); // keep the page; React re-renders instead
      onEvent(e);
    };
    for (const ev of events) el.addEventListener(ev, handler);
    return () => { for (const ev of events) el.removeEventListener(ev, handler); };
  }, [onEvent]);
  const attrs = Object.fromEntries(switches.map((s) => [s.attr, options[s.attr] ? "" : undefined]));
  return (
    <connect-llm-provider ref={ref} site-name="React example" theme={theme} layout={layout} no-auto-finish="" {...attrs}>
      {children}
    </connect-llm-provider>
  );
}

export default function App({ store, signInResult }) {
  const [options, setOptions] = useState(() => Object.fromEntries(switches.map((s) => [s.attr, s.on])));
  const [theme, setTheme] = useState("auto");
  const [layout, setLayout] = useState("vertical");
  const [language, setLanguage] = useState("English");
  const [log, setLog] = useState([]);
  const [status, setStatus] = useState(() => summary(store));
  const [setup, setSetup] = useState(() => store.active());
  const [text, setText] = useState("Say hello in five words.");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const onEvent = useRef((e) => {
    setLog((l) => [describe(e), ...l].slice(0, 8));
    setTimeout(() => { setSetup(store.active()); setStatus(summary(store)); }, 0);
  }).current;

  async function send() {
    setBusy(true);
    setAnswer("…");
    try { setAnswer(await ask(setup, text)); } catch (e) { setAnswer(e.message); } finally { setBusy(false); }
  }

  return (
    <main>
      <h1>Bring your own AI, in React</h1>
      <div className="layout">
        <ConnectLlmProvider store={store} strings={languages[language]} signInResult={signInResult}
          onEvent={onEvent} options={options} theme={theme} layout={layout}>
          <p slot="after-providers" className="slot">This line is the page's own, in the <code>after-providers</code> slot.</p>
        </ConnectLlmProvider>
        <aside>
          <fieldset>
            <legend>Attributes</legend>
            {switches.map((s) => (
              <label key={s.attr}>
                <input type="checkbox" checked={options[s.attr]} onChange={(e) => setOptions({ ...options, [s.attr]: e.target.checked })} />
                {s.label} <code>{s.attr}</code>
              </label>
            ))}
            <label>Theme <select value={theme} onChange={(e) => setTheme(e.target.value)}>{themes.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label>Layout <select value={layout} onChange={(e) => setLayout(e.target.value)}>{layouts.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label>Strings <select value={language} onChange={(e) => setLanguage(e.target.value)}>{Object.keys(languages).map((l) => <option key={l}>{l}</option>)}</select></label>
          </fieldset>
          <p className="status" aria-live="polite">{status}</p>
          <section className="try" aria-label="Try the key">
            <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="Message to send" />
            <button type="button" disabled={!setup || busy} onClick={send}>{setup ? `Send to ${setup.model}` : "Connect first"}</button>
            <p aria-live="polite">{answer}</p>
          </section>
          <details open>
            <summary>Events</summary>
            <ol className="log">{log.length ? log.map((l, i) => <li key={i}>{l}</li>) : <li>None yet.</li>}</ol>
          </details>
          <details>
            <summary>Open Agentic Web checks</summary>
            <ul className="checks">{checks(store).map((c, i) => <li key={i} data-result={c.result}>{c.result}: {c.text}</li>)}</ul>
          </details>
        </aside>
      </div>
    </main>
  );
}
