import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const out = join(mkdtempSync(join(tmpdir(), "vgr-rules-")), "rules.mjs");
await build({ entryPoints: ["src/update-rules.ts"], outfile: out, format: "esm", platform: "node", bundle: true, logLevel: "warning" });
const { shouldInstallNow, QUIET_MS } = await import(out);

test("an update installs only after the window has been in the tray for a while", () => {
  const now = 10_000_000;
  assert.equal(shouldInstallNow({ updateReady: false, windowVisible: false, hiddenSince: 0, now }), false, "nothing to install");
  assert.equal(shouldInstallNow({ updateReady: true, windowVisible: true, hiddenSince: null, now }), false, "never while the window is open");
  assert.equal(shouldInstallNow({ updateReady: true, windowVisible: false, hiddenSince: now - 1000, now }), false, "just closed");
  assert.equal(shouldInstallNow({ updateReady: true, windowVisible: false, hiddenSince: now - QUIET_MS, now }), true);
});
