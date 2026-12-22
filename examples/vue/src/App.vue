<script setup>
import { onMounted, reactive, ref } from "vue";
import { providers, switches, themes, layouts, languages, events, describe, summary, checks, ask } from "./showcase.js";

const props = defineProps({ store: Object, signInResult: Object });
const panel = ref(null);
const options = reactive(Object.fromEntries(switches.map((s) => [s.attr, s.on])));
const theme = ref("auto");
const layout = ref("vertical");
const language = ref("English");
const log = ref([]);
const status = ref(summary(props.store));
const setup = ref(props.store.active());
const text = ref("Say hello in five words.");
const answer = ref("");
const busy = ref(false);

// llm-apply would reload the page if the panel had the reload attribute; this app
// re-renders instead.
function onEvent(e) {
  if (e.type === "llm-apply") e.preventDefault();
  log.value = [describe(e), ...log.value].slice(0, 8);
  setTimeout(() => { setup.value = props.store.active(); status.value = summary(props.store); }, 0);
}

onMounted(() => {
  for (const ev of events) panel.value.addEventListener(ev, onEvent);
  if (props.signInResult) panel.value.showResult(props.signInResult, { apply: false });
});

async function send() {
  busy.value = true;
  answer.value = "…";
  try { answer.value = await ask(setup.value, text.value); } catch (e) { answer.value = e.message; } finally { busy.value = false; }
}
</script>

<template>
  <main>
    <h1>Bring your own AI, in Vue</h1>
    <div class="layout">
      <!-- .prop sets providers, store and strings as properties, which is what the panel reads.
           A boolean attribute is "" when on, and null takes it off. -->
      <connect-llm-provider
        ref="panel"
        site-name="Vue example"
        no-auto-finish
        :theme="theme"
        :layout="layout"
        :encryption="options.encryption ? '' : null"
        :simple="options.simple ? '' : null"
        :bare="options.bare ? '' : null"
        :hide-header="options['hide-header'] ? '' : null"
        :hide-saved="options['hide-saved'] ? '' : null"
        :hide-footer="options['hide-footer'] ? '' : null"
        :store.prop="store"
        :providers.prop="providers"
        :strings.prop="languages[language]"
      >
        <p slot="after-providers" class="slot">This line is the page's own, in the <code>after-providers</code> slot.</p>
      </connect-llm-provider>
      <aside>
        <fieldset>
          <legend>Attributes</legend>
          <label v-for="s in switches" :key="s.attr">
            <input type="checkbox" v-model="options[s.attr]" />
            {{ s.label }} <code>{{ s.attr }}</code>
          </label>
          <label>Theme <select v-model="theme"><option v-for="t in themes" :key="t">{{ t }}</option></select></label>
          <label>Layout <select v-model="layout"><option v-for="t in layouts" :key="t">{{ t }}</option></select></label>
          <label>Strings <select v-model="language"><option v-for="l in Object.keys(languages)" :key="l">{{ l }}</option></select></label>
        </fieldset>
        <p class="status" aria-live="polite">{{ status }}</p>
        <section class="try" aria-label="Try the key">
          <textarea v-model="text" aria-label="Message to send" />
          <button type="button" :disabled="!setup || busy" @click="send">{{ setup ? `Send to ${setup.model}` : "Connect first" }}</button>
          <p aria-live="polite">{{ answer }}</p>
        </section>
        <details open>
          <summary>Events</summary>
          <ol class="log"><li v-for="(l, i) in log" :key="i">{{ l }}</li><li v-if="!log.length">None yet.</li></ol>
        </details>
        <details>
          <summary>Open Agentic Web checks</summary>
          <ul class="checks"><li v-for="(c, i) in checks(store)" :key="i" :data-result="c.result">{{ c.result }}: {{ c.text }}</li></ul>
        </details>
      </aside>
    </div>
  </main>
</template>
