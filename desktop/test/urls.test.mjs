import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const out = join(mkdtempSync(join(tmpdir(), "vgr-urls-")), "urls.mjs");
await build({ entryPoints: ["src/urls.ts"], outfile: out, format: "esm", platform: "node", bundle: true, logLevel: "warning" });
const { normaliseShopUrl, isShopLink, canOpenOutside } = await import(out);

test("shop address", () => {
  assert.equal(normaliseShopUrl("billing.vgr.in"), "https://billing.vgr.in");
  assert.equal(normaliseShopUrl("  https://billing.vgr.in/bills?x=1 "), "https://billing.vgr.in");
  assert.equal(normaliseShopUrl("localhost:3000"), "http://localhost:3000");
  assert.equal(normaliseShopUrl("http://billing.vgr.in"), null, "plain http only for this laptop");
  assert.equal(normaliseShopUrl("not a shop"), null);
  assert.equal(normaliseShopUrl("javascript:alert(1)"), null);
  assert.equal(normaliseShopUrl(""), null);
});

test("links", () => {
  assert.ok(isShopLink("https://billing.vgr.in/b/abc", "https://billing.vgr.in"));
  assert.ok(!isShopLink("https://billing.vgr.in.evil.com/", "https://billing.vgr.in"));
  assert.ok(canOpenOutside("https://wa.me/91999"));
  assert.ok(canOpenOutside("whatsapp://send?phone=91999"));
  assert.ok(!canOpenOutside("file:///C:/Windows"));
  assert.ok(!canOpenOutside("javascript:alert(1)"));
});
