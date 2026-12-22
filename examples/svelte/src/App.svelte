<script>
  import { onMount } from "svelte";
  import { providers, switches, themes, layouts, languages, events, describe, summary, checks, ask } from "./showcase.js";

  let { store, signInResult } = $props();
  let panel;
  let options = $state(Object.fromEntries(switches.map((s) => [s.attr, s.on])));
  let theme = $state("auto");
  let layout = $state("vertical");
  let language = $state("English");
  let log = $state([]);
  let status = $state(summary(store));
  let setup = $state(store.active());
  let text = $state("Say hello in five words.");
  let answer = $state("");
  let busy = $state(false);

  // The panel takes providers, store and strings as properties, and its events say what
  // changed. llm-apply is cancelled: this app re-renders instead of reloading.
  onMount(() => {
    panel.store = store;
    panel.providers = providers;
    if (signInResult) panel.showResult(signInResult, { apply: false });
    const onEvent = (e) => {
      if (e.type === "llm-apply") e.preventDefault();
      log = [describe(e), ...log].slice(0, 8);
      setTimeout(() => { setup = store.active(); status = summary(store); }, 0);
    };
    for (const ev of events) panel.addEventListener(ev, onEvent);
    return () => { for (const ev of events) panel.removeEventListener(ev, onEvent); };
  });
  $effect(() => { panel.strings = languages[language]; });

  async function send() {
    busy = true;
    answer = "…";
    try { answer = await ask(setup, text); } catch (e) { answer = e.message; } finally { busy = false; }
  }
</script>

<main>
  <h1>Bring your own AI, in Svelte</h1>
  <div class="layout">
    <!-- A boolean attribute is "" when on; undefined takes it off. -->
    <connect-llm-provider bind:this={panel} site-name="Svelte example" no-auto-finish {theme} {layout}
      encryption={options.encryption ? "" : undefined}
      simple={options.simple ? "" : undefined}
      bare={options.bare ? "" : undefined}
      hide-header={options["hide-header"] ? "" : undefined}
      hide-saved={options["hide-saved"] ? "" : undefined}
      hide-footer={options["hide-footer"] ? "" : undefined}>
      <p slot="after-providers" class="slot">This line is the page's own, in the <code>after-providers</code> slot.</p>
    </connect-llm-provider>
    <aside>
      <fieldset>
        <legend>Attributes</legend>
        {#each switches as s (s.attr)}
          <label><input type="checkbox" bind:checked={options[s.attr]} /> {s.label} <code>{s.attr}</code></label>
        {/each}
        <label>Theme <select bind:value={theme}>{#each themes as t}<option>{t}</option>{/each}</select></label>
        <label>Layout <select bind:value={layout}>{#each layouts as t}<option>{t}</option>{/each}</select></label>
        <label>Strings <select bind:value={language}>{#each Object.keys(languages) as l}<option>{l}</option>{/each}</select></label>
      </fieldset>
      <p class="status" aria-live="polite">{status}</p>
      <section class="try" aria-label="Try the key">
        <textarea bind:value={text} aria-label="Message to send"></textarea>
        <button type="button" disabled={!setup || busy} onclick={send}>{setup ? `Send to ${setup.model}` : "Connect first"}</button>
        <p aria-live="polite">{answer}</p>
      </section>
      <details open>
        <summary>Events</summary>
        <ol class="log">{#each log as l}<li>{l}</li>{:else}<li>None yet.</li>{/each}</ol>
      </details>
      <details>
        <summary>Open Agentic Web checks</summary>
        <ul class="checks">{#each checks(store) as c}<li data-result={c.result}>{c.result}: {c.text}</li>{/each}</ul>
      </details>
    </aside>
  </div>
</main>
