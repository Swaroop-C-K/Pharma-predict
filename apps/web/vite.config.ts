/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The API is reached through a same-origin proxy so session cookies stay first-party and no CORS is needed.
export default defineConfig({
  base: process.env.VITE_BASE ?? "/", // GitHub Pages serves the project under /Pharma-predict/
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": { target: process.env.API_URL ?? "http://localhost:4000", changeOrigin: false } } },
  test: { environment: "jsdom", globals: true, setupFiles: ["./src/test/setup.ts"], css: false },
});
