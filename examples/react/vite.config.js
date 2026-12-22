import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// es2022: main.jsx awaits finishSignIn() at the top level, before React renders.
export default defineConfig({ plugins: [react()], build: { target: "es2022" } });
