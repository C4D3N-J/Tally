import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

export default defineConfig({
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(process.env.VERSION_NAME || pkg.version) },
  build: { target: "es2022", outDir: "dist", assetsInlineLimit: 0 },
  server: { host: true },
});
