import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

// es2022: main.js awaits finishSignIn() at the top level, before Svelte mounts.
export default defineConfig({ plugins: [svelte()], build: { target: "es2022" } });
