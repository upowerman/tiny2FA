import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const siteRoot = fileURLToPath(new URL(".", import.meta.url));
const outDir = fileURLToPath(new URL("../.output/site", import.meta.url));

export default defineConfig({
  root: siteRoot,
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    outDir,
    emptyOutDir: true,
  },
  server: {
    port: 4173,
    fs: {
      allow: [fileURLToPath(new URL("..", import.meta.url))],
    },
  },
});
