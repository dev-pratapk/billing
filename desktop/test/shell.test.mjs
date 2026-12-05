// Starts the real desktop app (Electron) against a tiny local server and checks the D1 behaviour (ADR 0024).
// Linux CI needs a display: run under xvfb-run.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron } from "playwright";

let server, base;
const opened = [];

// A small stand-in for the app's agent API (ADR 0018): one bill waiting for WhatsApp
const GOOD_KEY = "vgr_agent_test_key_0123456789";
const agentLog = { beats: 0, finished: [], jobGiven: false };
async function agentApi(req, res) {
  let body = "";
  for await (const c of req) body += c;
  res.setHeader("content-type", "application/json");
  if (req.headers.authorization !== `Bearer ${GOOD_KEY}`) {
    res.statusCode = 401;
    return res.end(JSON.stringify({ ok: false, error: "Unknown or turned-off agent token." }));
  }
  if (req.url === "/api/agent/heartbeat") {
    agentLog.beats++;
    return res.end(JSON.stringify({ ok: true, kind: "whatsapp", name: "Counter laptop" }));
  }
  if (req.url === "/api/agent/jobs/claim") {
    const jobs = agentLog.jobGiven
      ? []
      : [{ id: "11111111-1111-4111-8111-111111111111", kind: "whatsapp", printSize: null, attempts: 1, phone: "9876543210", message: "Thank you! Your bill: http://x/b/abc", pdfStored: true, doc: { invoiceNo: "VGR-0042" } }];
    agentLog.jobGiven = true;
    return res.end(JSON.stringify({ ok: true, jobs }));
  }
  const m = req.url.match(/^\/api\/agent\/jobs\/([\w-]+)$/);
  if (m) {
    agentLog.finished.push({ id: m[1], ...JSON.parse(body) });
    return res.end(JSON.stringify({ ok: true }));
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ ok: false, error: "Not found." }));
}

before(async () => {
  server = createServer(async (req, res) => {
    if (req.url.startsWith("/api/agent/")) return agentApi(req, res);
    // Full backup: like the app, only for the owner's login (a cookie here)
    if (req.url === "/api/export/backup") {
      const who = /role=(\w+)/.exec(req.headers.cookie ?? "")?.[1];
      if (!who) return (res.statusCode = 401), res.end("Please log in.");
      if (who !== "owner") return (res.statusCode = 403), res.end("Only the owner can export data.");
      res.setHeader("content-type", "application/zip");
      res.setHeader("content-disposition", 'attachment; filename="vgr-backup_2026-12-04.zip"');
      return res.end(Buffer.from("PK-test-zip"));
    }
    if (req.url.startsWith("/login-as-")) {
      res.setHeader("set-cookie", `role=${req.url.slice(10)}; Path=/; Max-Age=86400`); // kept on disk, like the real login
      return res.end("<h1>Logged in</h1>");
    }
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

test("prints with no print window on the printer chosen for each size", async () => {
  const fake = mkdtempSync(join(tmpdir(), "vgr-print-"));
  const { app, done } = await launch({ VGR_URL: base, VGR_PRINT_FAKE_DIR: fake });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("h1:text('Shop')");
    const pdf = [37, 80, 68, 70, 45, 49, 46, 55]; // "%PDF-1.7"

    // Nothing chosen yet: the shop app falls back to the print window
    assert.deepEqual(await page.evaluate((b) => window.vgrDesktop.print(new Uint8Array(b), "a4"), pdf), { ok: false, reason: "not-set" });
    assert.equal(await page.evaluate(() => window.vgrDesktop.testPrint("thermal80")), "Choose a printer first.");
    assert.ok(Array.isArray((await page.evaluate(() => window.vgrDesktop.printers())).list));

    await page.evaluate(() => window.vgrDesktop.setPrinter("a4", "Office A4"));
    await page.evaluate(() => window.vgrDesktop.setPrinter("thermal80", "TVS RP3160"));
    assert.deepEqual((await page.evaluate(() => window.vgrDesktop.printers())).chosen, { thermal80: "TVS RP3160", a4: "Office A4" });
    assert.deepEqual(await page.evaluate((b) => window.vgrDesktop.print(new Uint8Array(b), "a4"), pdf), { ok: true });
    assert.equal(await page.evaluate(() => window.vgrDesktop.testPrint("thermal80")), null);

    const files = readdirSync(fake).sort();
    assert.deepEqual(files, ["1-a4-Office_A4.pdf", "2-thermal80-TVS_RP3160.pdf"]);
    assert.equal(readFileSync(join(fake, files[0]), "latin1"), "%PDF-1.7");
    assert.ok(readFileSync(join(fake, files[1]), "latin1").startsWith("%PDF"), "test page is a PDF");

    // A bad size is refused
    assert.equal((await page.evaluate((b) => window.vgrDesktop.print(new Uint8Array(b), "a3"), pdf)).ok, false);
  } finally {
    await done();
    rmSync(fake, { recursive: true, force: true });
  }
});

test("the choice of printers is kept after the app is closed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "vgr-keep-"));
  const env = { ...process.env, VGR_URL: base, VGR_USER_DATA: dir, VGR_NO_MAXIMIZE: "1" };
  try {
    let app = await electron.launch({ args: [".", "--no-sandbox"], env });
    let page = await app.firstWindow();
    await page.waitForSelector("h1:text('Shop')");
    await page.evaluate(() => window.vgrDesktop.setPrinter("a4", "Office A4"));
    await app.close();
    app = await electron.launch({ args: [".", "--no-sandbox"], env });
    page = await app.firstWindow();
    await page.waitForSelector("h1:text('Shop')");
    assert.equal((await page.evaluate(() => window.vgrDesktop.printers())).chosen.a4, "Office A4");
    await app.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runs the WhatsApp sender on this laptop with the key from Settings, again after a restart", async () => {
  const fake = mkdtempSync(join(tmpdir(), "vgr-wa-"));
  const dir = mkdtempSync(join(tmpdir(), "vgr-sender-"));
  const env = { ...process.env, VGR_URL: base, VGR_USER_DATA: dir, VGR_NO_MAXIMIZE: "1", VGR_AGENT_FAKE_DIR: fake };
  const until = async (fn, what) => {
    for (let i = 0; i < 80; i++) {
      if (await fn()) return;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`Timed out: ${what}`);
  };
  try {
    let app = await electron.launch({ args: [".", "--no-sandbox"], env });
    let page = await app.firstWindow();
    await page.waitForSelector("h1:text('Shop')");
    const status = () => page.evaluate(() => window.vgrDesktop.senderStatus());
    assert.equal((await status()).configured, false);

    // A key that was turned off is refused and forgotten
    await page.evaluate(() => window.vgrDesktop.startSender("vgr_agent_turned_off_key_000000"));
    await until(async () => (await status()).refused, "refused");
    assert.equal((await status()).configured, false);

    // The right key: the waiting bill goes out (test mode writes it to a file)
    assert.equal(await page.evaluate((k) => window.vgrDesktop.startSender(k), GOOD_KEY), null);
    await until(() => agentLog.finished.length === 1, "bill sent");
    assert.deepEqual(agentLog.finished[0], { id: "11111111-1111-4111-8111-111111111111", ok: true });
    const sent = readFileSync(join(fake, "whatsapp.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual(sent, [{ invoiceNo: "VGR-0042", phone: "9876543210", message: "Thank you! Your bill: http://x/b/abc" }]);
    const s = await status();
    assert.equal(s.running, true);
    assert.equal(s.state, "ready");
    assert.equal(s.name, "Counter laptop");
    await app.close();

    // Next start: the sender starts again by itself with the saved key
    const beats = agentLog.beats;
    app = await electron.launch({ args: [".", "--no-sandbox"], env });
    page = await app.firstWindow();
    await page.waitForSelector("h1:text('Shop')");
    await until(() => agentLog.beats > beats, "heartbeat after restart");
    await until(async () => (await status()).running, "running after restart");

    // Turned off from Settings: stops and forgets the key
    await page.evaluate(() => window.vgrDesktop.stopSender());
    assert.deepEqual(
      (({ configured, running }) => ({ configured, running }))(await status()),
      { configured: false, running: false },
    );
    await app.close();
  } finally {
    rmSync(fake, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});

test("daily backup file: made with the owner's login, refused with staff, keeps the newest 30", async () => {
  const backups = mkdtempSync(join(tmpdir(), "vgr-backups-"));
  for (let d = 1; d <= 30; d++) writeFileSync(join(backups, `vgr-backup_2026-11-${String(d).padStart(2, "0")}.zip`), "old");
  const { app, done } = await launch({ VGR_URL: base, VGR_BACKUP_DIR: backups, VGR_BACKUP_FIRST_MS: "60000000" });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("h1:text('Shop')");
    assert.match(await page.evaluate(() => window.vgrDesktop.backupNow()), /Not logged in/);

    await page.goto(`${base}/login-as-staff`);
    await page.goto(base);
    assert.match(await page.evaluate(() => window.vgrDesktop.backupNow()), /Only the owner/);
    assert.equal((await page.evaluate(() => window.vgrDesktop.backupStatus())).lastOk, null);

    await page.goto(`${base}/login-as-owner`);
    await page.goto(base);
    assert.equal(await page.evaluate(() => window.vgrDesktop.backupNow()), null);
    const st = await page.evaluate(() => window.vgrDesktop.backupStatus());
    assert.equal(st.lastFile, "vgr-backup_2026-12-04.zip");
    assert.equal(st.lastError, null);
    assert.equal(st.folder, backups);
    const files = readdirSync(backups).sort();
    assert.equal(files.length, 30, "keeps the newest 30");
    assert.equal(files[0], "vgr-backup_2026-11-02.zip");
    assert.equal(files.at(-1), "vgr-backup_2026-12-04.zip");
    assert.equal(readFileSync(join(backups, files.at(-1)), "utf8"), "PK-test-zip");
  } finally {
    await done();
    rmSync(backups, { recursive: true, force: true });
  }
});

test("the backup is made by itself after the app starts", async () => {
  const backups = mkdtempSync(join(tmpdir(), "vgr-backups-"));
  const dir = mkdtempSync(join(tmpdir(), "vgr-auto-"));
  const env = { ...process.env, VGR_URL: base, VGR_USER_DATA: dir, VGR_NO_MAXIMIZE: "1", VGR_BACKUP_DIR: backups };
  let app;
  try {
    // Log in as the owner first (the cookie is kept in the app's profile)
    app = await electron.launch({ args: [".", "--no-sandbox"], env: { ...env, VGR_BACKUP_FIRST_MS: "60000000" } });
    const page = await app.firstWindow();
    await page.goto(`${base}/login-as-owner`);
    await app.close();
    app = await electron.launch({ args: [".", "--no-sandbox"], env: { ...env, VGR_BACKUP_FIRST_MS: "500" } });
    await app.firstWindow();
    for (let i = 0; i < 40 && readdirSync(backups).length === 0; i++) await new Promise((r) => setTimeout(r, 250));
    assert.deepEqual(readdirSync(backups), ["vgr-backup_2026-12-04.zip"]);
  } finally {
    await app?.close().catch(() => undefined);
    rmSync(backups, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});

test("closing the window keeps the app running in the tray; opening it again shows the window", async () => {
  const { app, done } = await launch({ VGR_URL: base });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("h1:text('Shop')");
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await new Promise((r) => setTimeout(r, 500));
    const after = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible()));
    assert.deepEqual(after, [false], "window hidden, not closed; the app is still running");
    // Opening the shortcut again (a second copy) brings it back
    await app.evaluate(({ app }) => app.emit("second-instance"));
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible())), [true]);
  } finally {
    await done();
  }
});

test("the self-updater loads inside Electron", async () => {
  const { app, done } = await launch({ VGR_URL: base, VGR_UPDATE_SELFTEST: "1" });
  try {
    const line = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("no self-test line")), 15_000);
      app.process().stdout.on("data", (d) => {
        const m = /updater-selftest: (.*)/.exec(String(d));
        if (m) (clearTimeout(t), resolve(m[1].trim()));
      });
    });
    assert.equal(line, "function");
  } finally {
    await done();
  }
});
