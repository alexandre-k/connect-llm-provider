<script>
  import { onMount } from "svelte";
  import { providers } from "./providers.js";
  import { ask } from "./chat.js";

  let { store, signInResult } = $props();
  let panel;
  let setup = $state(store.active());
  let text = $state("Say hello in five words.");
  let answer = $state("");
  let busy = $state(false);

  // The panel takes its providers and store as properties, and its events say the setup in
  // use changed. llm-apply is cancelled: this app re-renders instead of reloading.
  onMount(() => {
    panel.store = store;
    panel.providers = providers;
    if (signInResult) panel.showResult(signInResult, { apply: false });
    const changed = (e) => {
      if (e.type === "llm-apply") e.preventDefault();
      setTimeout(() => { setup = store.active(); }, 0);
    };
    const events = ["llm-apply", "llm-signin", "llm-disconnect", "llm-remove"];
    for (const ev of events) panel.addEventListener(ev, changed);
    return () => { for (const ev of events) panel.removeEventListener(ev, changed); };
  });

  async function send() {
    busy = true;
    answer = "…";
    try { answer = await ask(setup, text); } catch (e) { answer = e.message; } finally { busy = false; }
  }
</script>

<main>
  <h1>Bring your own AI, in Svelte</h1>
  <connect-llm-provider bind:this={panel} site-name="Svelte example" theme="auto" no-auto-finish></connect-llm-provider>
  <section class="try" aria-label="Try the key">
    <textarea bind:value={text} aria-label="Message to send"></textarea>
    <button type="button" disabled={!setup || busy} onclick={send}>{setup ? `Send to ${setup.model}` : "Connect first"}</button>
    <p aria-live="polite">{answer}</p>
  </section>
</main>
