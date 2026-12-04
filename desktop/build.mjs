// Bundles the main process and the preload into dist/ (ADR 0024).
// VGR_URL at build time becomes the shop address the installer opens; without it the app asks on first start.
// The main process is ESM (Baileys, the WhatsApp library, is ESM only); the preload must stay CommonJS.
// npm packages stay outside the bundle and load from node_modules; the shared code from agent/ and the
// app's bill PDF code (src/lib/bill-pdf) is bundled in through tsconfig paths.
import { build } from "esbuild";

const common = { bundle: true, platform: "node", target: "node22", packages: "external", tsconfig: "tsconfig.json", logLevel: "warning" };
await build({
  ...common,
  entryPoints: ["src/main.ts"],
  outfile: "dist/main.mjs",
  format: "esm",
  define: { __DEFAULT_URL__: JSON.stringify(process.env.VGR_URL?.trim() ?? "") },
});
await build({ ...common, entryPoints: ["src/preload.ts"], outfile: "dist/preload.cjs", format: "cjs" });
