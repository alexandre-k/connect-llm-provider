<script setup>
import { onMounted, ref } from "vue";
import { providers } from "./providers.js";
import { ask } from "./chat.js";

const props = defineProps({ store: Object, signInResult: Object });
const panel = ref(null);
const setup = ref(props.store.active());
const text = ref("Say hello in five words.");
const answer = ref("");
const busy = ref(false);

// The panel's events say the setup in use changed. llm-apply would reload the page if the
// panel had the reload attribute; this app re-renders instead.
function changed(e) {
  if (e.type === "llm-apply") e.preventDefault();
  setTimeout(() => { setup.value = props.store.active(); }, 0);
}

onMounted(() => {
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
    <!-- .prop sets providers and store as properties, which is what the panel reads. -->
    <connect-llm-provider
      ref="panel"
      site-name="Vue example"
      theme="auto"
      no-auto-finish
      :store.prop="store"
      :providers.prop="providers"
      @llm-apply="changed"
      @llm-signin="changed"
      @llm-disconnect="changed"
      @llm-remove="changed"
    />
    <section class="try" aria-label="Try the key">
      <textarea v-model="text" aria-label="Message to send" />
      <button type="button" :disabled="!setup || busy" @click="send">{{ setup ? `Send to ${setup.model}` : "Connect first" }}</button>
      <p aria-live="polite">{{ answer }}</p>
    </section>
  </main>
</template>
