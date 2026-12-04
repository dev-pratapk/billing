// Bundles the main process and the preload into dist/ (ADR 0024).
// VGR_URL at build time becomes the shop address the installer opens; without it the app asks on first start.
import { build } from "esbuild";

const common = { bundle: true, platform: "node", target: "node22", format: "cjs", external: ["electron", "electron-updater", "pdf-to-printer"], logLevel: "warning" };
await build({
  ...common,
  entryPoints: ["src/main.ts"],
  outfile: "dist/main.cjs",
  define: { __DEFAULT_URL__: JSON.stringify(process.env.VGR_URL?.trim() ?? "") },
});
await build({ ...common, entryPoints: ["src/preload.ts"], outfile: "dist/preload.cjs" });
