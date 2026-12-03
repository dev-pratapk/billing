// Starts the real desktop app (Electron) against a tiny local server and checks the D1 behaviour (ADR 0024).
// Linux CI needs a display: run under xvfb-run.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron } from "playwright";

let server, base;
const opened = [];

before(async () => {
  server = createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    if (req.url === "/next") return res.end("<title>Next page</title><h1>Next</h1>");
    res.end(`<title>VGR Boutique</title><h1>Shop</h1>
      <a id="inside" href="/next">inside</a>
      <a id="wa" href="https://wa.me/919999999999?text=hi">wa</a>
      <a id="wa-tab" target="_blank" href="https://wa.me/919999999999">wa tab</a>
      <script>document.title = "VGR Boutique"; window.desk = typeof window.vgrDesktop</script>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

async function launch(env) {
  const dir = mkdtempSync(join(tmpdir(), "vgr-desk-"));
  const app = await electron.launch({
    args: [".", "--no-sandbox"],
    env: { ...process.env, VGR_USER_DATA: dir, VGR_NO_MAXIMIZE: "1", ...env },
  });
  // Record outside links instead of opening a real browser
  await app.evaluate(({ shell }) => {
    globalThis.__opened = [];
    shell.openExternal = async (u) => void globalThis.__opened.push(u);
  });
  return { app, dir, done: async () => (await app.close(), rmSync(dir, { recursive: true, force: true })) };
}

test("opens the shop, keeps inside links in the window, sends WhatsApp links outside", async () => {
  const { app, done } = await launch({ VGR_URL: base });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("h1:text('Shop')");
    assert.equal(await page.evaluate(() => window.desk), "object");
    assert.equal(await page.evaluate(() => window.vgrDesktop.isDesktop), true);

    // A plain click: the app cancels these navigations, so Playwright's wait for them would hang
    await page.evaluate(() => (document.getElementById("wa").click(), document.getElementById("wa-tab").click()));
    await page.waitForTimeout(500);
    assert.ok(page.url().startsWith(base), "WhatsApp link must not replace the shop page");
    opened.push(...(await app.evaluate(() => globalThis.__opened)));
    assert.equal(opened.length, 2);
    assert.ok(opened.every((u) => u.startsWith("https://wa.me/")));
    assert.equal(app.windows().length, 1);

    await page.evaluate(() => document.getElementById("inside").click());
    await page.waitForSelector("h1:text('Next')");
  } finally {
    await done();
  }
});

test("asks for the shop address on first start, rejects a bad one, then opens it", async () => {
  const { app, done } = await launch({ VGR_URL: "" });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("text=Set up this laptop");
    await page.fill("#url", "not a shop");
    await page.click("button");
    await page.waitForSelector("text=does not look like a shop address");
    await page.fill("#url", base.replace("http://", ""));
    await page.click("button");
    await page.waitForSelector("h1:text('Shop')");
  } finally {
    await done();
  }
});

test("shows the no-connection page when the shop cannot be reached", async () => {
  const { app, done } = await launch({ VGR_URL: "http://localhost:1" });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("text=Cannot reach the shop app", { timeout: 15_000 });
  } finally {
    await done();
  }
});
