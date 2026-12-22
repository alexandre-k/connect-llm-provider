import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  // Tell Vue that <connect-llm-provider> is a web component, not a Vue component.
  plugins: [vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === "connect-llm-provider" } } })],
  // es2022: main.js awaits finishSignIn() at the top level, before Vue mounts.
  build: { target: "es2022" },
});
