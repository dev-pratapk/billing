/**
 * VGR Boutique desktop app (ADR 0024): a window on the shop's live web app for the Windows counter
 * laptop. It keeps the login, starts with Windows, updates itself, and opens WhatsApp / outside links in
 * the normal browser, and prints bills with no print window on the printer chosen per size (D2).
 * It can also run the shop's WhatsApp sender (D3), so no separate server is needed.
 *
 * Shop address: VGR_URL when the program starts (tests, trying a different server), else the one saved on
 * this laptop, else the one built into the installer, else the setup page asks for it.
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, shell, session, Tray } from "electron";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Backups, istDay } from "./backup";
import { PRINT_SIZES, printPdf, type PrintSize } from "./print";
import { SenderHost } from "./sender";
import { Store } from "./store";
import { shouldInstallNow } from "./update-rules";
import { canOpenOutside, isShopLink, normaliseShopUrl } from "./urls";

declare const __DEFAULT_URL__: string;
const here = dirname(fileURLToPath(import.meta.url));

// Tests and a second copy for trying things use their own folder so they never touch the shop's login
if (process.env.VGR_USER_DATA) app.setPath("userData", process.env.VGR_USER_DATA);

const store = new Store(join(app.getPath("userData"), "settings.json"));
const staticPage = (name: string) => join(here, "..", "static", name);
let win: BrowserWindow | null = null;
const sender = new SenderHost(app.getPath("userData"), () => shopUrl());
const backups = new Backups(store, () => shopUrl());
let tray: Tray | null = null;
/** True once the app is really ending (Quit), so closing the window no longer just hides it. */
let quitting = false;

function shopUrl(): string | null {
  return normaliseShopUrl(process.env.VGR_URL ?? "") ?? store.get().shopUrl ?? normaliseShopUrl(__DEFAULT_URL__);
}

function openShop() {
  const url = shopUrl();
  if (!win) return;
  if (!url) void win.loadFile(staticPage("setup.html"));
  else void win.loadURL(url);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: "VGR Boutique",
    backgroundColor: "#ffffff",
    autoHideMenuBar: true,
    webPreferences: { preload: join(here, "preload.cjs"), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  win.on("hide", () => (hiddenSince = Date.now()));
  win.on("show", () => (hiddenSince = null));
  win.once("ready-to-show", () => {
    if (process.env.VGR_NO_MAXIMIZE !== "1") win?.maximize();
    win?.show();
  });

  // Closing the window keeps the app in the tray (next to the clock): WhatsApp keeps sending and the
  // next bill opens at once. Quit from the tray menu or App → Quit ends it.
  win.on("close", (e) => {
    if (quitting || !tray) return;
    e.preventDefault();
    win?.hide();
    if (!store.get().trayHintShown && process.platform === "win32") {
      tray.displayBalloon({ title: "VGR Boutique is still open", content: "It keeps sending bills on WhatsApp. Click the VGR icon near the clock to open it." });
      store.set({ trayHintShown: true });
    }
  });

  const wc = win.webContents;
  // Links inside the shop app stay in this window; anything else (wa.me, Google Maps) opens outside
  wc.on("will-navigate", (e, link) => {
    const shop = shopUrl();
    if (shop && isShopLink(link, shop)) return;
    if (link.startsWith("file:")) return; // setup / offline pages
    e.preventDefault();
    if (canOpenOutside(link)) void shell.openExternal(link);
  });
  wc.setWindowOpenHandler(({ url }) => {
    const shop = shopUrl();
    if (shop && isShopLink(url, shop)) {
      return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true } } };
    }
    if (url === "about:blank" || url.startsWith("blob:")) return { action: "allow" };
    if (canOpenOutside(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  // No internet or the server is down: show a plain page that keeps trying
  wc.on("did-fail-load", (_e, code, desc, failedUrl, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted by a new navigation */) return;
    const shop = shopUrl();
    if (!shop || !isShopLink(failedUrl, shop)) return;
    void win?.loadFile(staticPage("offline.html"), { query: { reason: desc } });
  });
  wc.on("render-process-gone", () => openShop());

  openShop();
}

function buildMenu() {
  const startsWithWindows = () => app.getLoginItemSettings().openAtLogin;
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: "App",
      submenu: [
        { label: "Home", accelerator: "Alt+Home", click: () => openShop() },
        { role: "reload" },
        { label: "Back", accelerator: "Alt+Left", click: () => win?.webContents.navigationHistory.goBack() },
        { type: "separator" },
        {
          label: "Start with Windows",
          type: "checkbox",
          checked: startsWithWindows(),
          enabled: process.platform === "win32",
          click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
        },
        {
          label: "Change shop address…",
          click: async () => {
            const r = await dialog.showMessageBox(win!, {
              type: "question",
              buttons: ["Change", "Cancel"],
              defaultId: 1,
              message: "Change the shop address?",
              detail: `Now: ${shopUrl() ?? "not set"}. Only do this if the owner asked you to.`,
            });
            if (r.response !== 0) return;
            store.set({ shopUrl: null });
            void win?.loadFile(staticPage("setup.html"));
          },
        },
        {
          label: "Printers…",
          click: () => {
            const shop = shopUrl();
            if (shop) void win?.loadURL(`${shop}/settings?tab=sending`);
          },
        },
        { label: "Check for updates", enabled: app.isPackaged, click: () => void checkUpdates(true) },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    { label: "View", submenu: [{ role: "zoomIn" }, { role: "zoomOut" }, { role: "resetZoom" }, { type: "separator" }, { role: "togglefullscreen" }, { role: "toggleDevTools" }] },
    { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---- Updates (ADR 0025) ----------------------------------------------------------------------
// New versions come from the release pipeline. They download in the background and install when the
// window has been in the tray for a few minutes (never in the middle of a bill), or on "Restart to update".
type Updater = import("electron-updater").AppUpdater;
let updater: Updater | null = null;
let updateReady: string | null = null;
let hiddenSince: number | null = null;

const updateLog = (msg: string) =>
  void mkdir(join(app.getPath("userData"), "logs"), { recursive: true })
    .then(() => appendFile(join(app.getPath("userData"), "logs", "updates.log"), `${new Date().toISOString()}  ${msg}\n`))
    .catch(() => undefined);

async function getUpdater(): Promise<Updater> {
  if (updater) return updater;
  // electron-updater is CommonJS with getters: its named export is not seen from ESM, use the default
  const mod = await import("electron-updater");
  const u = ((mod as unknown as { default?: { autoUpdater: Updater } }).default ?? (mod as unknown as { autoUpdater: Updater })).autoUpdater;
  u.autoDownload = true;
  u.autoInstallOnAppQuit = true;
  u.on("error", (err) => updateLog(`error: ${err?.message ?? err}`));
  u.on("update-available", (info) => updateLog(`downloading ${info.version}`));
  u.on("update-downloaded", (info) => {
    updateReady = info.version;
    updateLog(`ready ${info.version}`);
    void refreshTray();
  });
  updater = u;
  return u;
}

async function checkUpdates(byHand = false) {
  if (!app.isPackaged) return;
  try {
    const u = await getUpdater();
    const r = await u.checkForUpdates();
    if (byHand) {
      const newer = r?.isUpdateAvailable ? r.updateInfo.version : null;
      void dialog.showMessageBox(win!, newer
        ? { message: `Version ${newer} is downloading.`, detail: "It installs by itself when the app is in the tray (closed window), or use Restart to update in the tray menu." }
        : { message: "You have the latest version.", detail: `Version ${app.getVersion()}` });
    }
  } catch (err) {
    updateLog(`check failed: ${err instanceof Error ? err.message : err}`);
    if (byHand) void dialog.showMessageBox(win!, { type: "warning", message: "Could not check for updates.", detail: err instanceof Error ? err.message : String(err) });
  }
}

function installUpdate() {
  if (!updater || !updateReady) return;
  updateLog(`installing ${updateReady}`);
  // Silent install, then the new version opens by itself
  updater.quitAndInstall(true, true);
}

/** True when the call comes from the shop app itself (not an outside page or a local page). */
function fromShop(e: Electron.IpcMainInvokeEvent): boolean {
  const shop = shopUrl();
  return Boolean(shop && e.senderFrame && isShopLink(e.senderFrame.url, shop));
}
const isSize = (v: unknown): v is PrintSize => PRINT_SIZES.includes(v as PrintSize);

/** A one-page PDF that says the printer works, at the paper size (80 mm roll or A4). */
async function testPage(size: PrintSize): Promise<Uint8Array> {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    const html = `<title>VGR Boutique test print</title><body style="font:14px sans-serif;margin:0;padding:8px"><h2 style="margin:0 0 6px">VGR Boutique</h2>
      <p style="margin:0">Test print: ${size === "a4" ? "A4 printer" : "80 mm receipt printer"} works.</p><p style="margin:6px 0 0">${when}</p></body>`;
    await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const pageSize = size === "a4" ? "A4" : { width: 80 / 25.4, height: 50 / 25.4 };
    return new Uint8Array(await w.webContents.printToPDF({ pageSize, margins: { marginType: "none" }, printBackground: false }));
  } finally {
    w.destroy();
  }
}

ipcMain.handle("vgr:print", async (e, pdf: unknown, size: unknown) => {
  if (!fromShop(e) || !isSize(size) || !(pdf instanceof Uint8Array) || pdf.byteLength > 20_000_000) return { ok: false, reason: "failed", error: "Not allowed" };
  const printer = store.get().printers[size];
  if (!printer) return { ok: false, reason: "not-set" };
  try {
    await printPdf(pdf, printer, size);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: "failed", error: err instanceof Error ? err.message : String(err) };
  }
});
ipcMain.handle("vgr:printers", async (e) => {
  if (!fromShop(e)) return { list: [], chosen: { thermal80: null, a4: null } };
  const list = (await e.sender.getPrintersAsync()).map((p) => ({ name: p.name, label: p.displayName || p.name }));
  return { list, chosen: store.get().printers };
});
ipcMain.handle("vgr:set-printer", (e, size: unknown, name: unknown) => {
  if (!fromShop(e) || !isSize(size)) return;
  const printers = store.get().printers;
  printers[size] = typeof name === "string" && name.trim() ? name.trim().slice(0, 200) : null;
  store.set({ printers });
});
ipcMain.handle("vgr:test-print", async (e, size: unknown) => {
  if (!fromShop(e) || !isSize(size)) return "Not allowed here.";
  const printer = store.get().printers[size];
  if (!printer) return "Choose a printer first.";
  try {
    await printPdf(await testPage(size), printer, size);
    return null;
  } catch (err) {
    return `Could not print: ${err instanceof Error ? err.message : String(err)}`;
  }
});

// WhatsApp sender on this laptop (D3). The key comes from Settings in the shop app.
ipcMain.handle("vgr:sender-status", (e) => (fromShop(e) ? sender.status() : null));
ipcMain.handle("vgr:sender-start", async (e, key: unknown) => {
  if (!fromShop(e) || typeof key !== "string" || key.length < 20 || key.length > 200) return "Not allowed here.";
  await sender.begin(key);
  return null;
});
ipcMain.handle("vgr:sender-stop", async (e) => {
  if (!fromShop(e)) return;
  await sender.end(true);
});

ipcMain.handle("vgr:version", () => app.getVersion());
ipcMain.handle("vgr:save-shop-url", (e, raw: unknown) => {
  if (!e.senderFrame?.url.startsWith("file:")) return "Not allowed here.";
  const url = normaliseShopUrl(String(raw ?? ""));
  if (!url) return "That does not look like a shop address. Example: billing.vgrboutique.in";
  store.set({ shopUrl: url });
  openShop();
  return null;
});
ipcMain.handle("vgr:retry", (e) => {
  if (!e.senderFrame?.url.startsWith("file:")) return;
  openShop();
});

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createTray() {
  if (process.env.VGR_NO_TRAY === "1") return;
  const icon = nativeImage.createFromPath(staticPage("icon.png")).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip("VGR Boutique");
  tray.on("click", showWindow);
  void refreshTray();
  setInterval(() => void refreshTray(), 15_000);
}

async function refreshTray() {
  if (!tray) return;
  const s = await sender.status();
  const wa = !s.configured ? "WhatsApp: not on this laptop" : s.state === "ready" ? "WhatsApp: connected" : s.state === "needs_qr" ? "WhatsApp: scan the QR in Settings" : "WhatsApp: not connected";
  const b = backups.status();
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open VGR Boutique", click: showWindow },
      { type: "separator" },
      { label: wa, enabled: false },
      { label: b.lastOk ? `Backup: ${istDay(new Date(b.lastOk)) === istDay() ? "today" : istDay(new Date(b.lastOk))}` : "Backup: none yet", enabled: false },
      { label: "Back up now", click: () => void backups.now().then(refreshTray) },
      { label: "Open backups folder", click: () => void shell.openPath(backups.folder) },
      { type: "separator" },
      ...(updateReady
        ? [
            { label: `Update ${updateReady} ready: installs when the window is closed`, enabled: false },
            { label: "Restart to update now", click: installUpdate },
          ]
        : [{ label: `Version ${app.getVersion()}`, enabled: false }]),
      { type: "separator" },
      { label: "Quit VGR Boutique", click: () => app.quit() },
    ]),
  );
}

// Daily backup file (D4). Shop page only.
ipcMain.handle("vgr:backup-status", (e) => (fromShop(e) ? backups.status() : null));
ipcMain.handle("vgr:backup-now", (e) => (fromShop(e) ? backups.now() : "Not allowed here."));
ipcMain.handle("vgr:backup-open", async (e) => {
  if (!fromShop(e)) return;
  await mkdir(backups.folder, { recursive: true });
  await shell.openPath(backups.folder);
});

// One copy only: opening the shortcut again brings the open window to the front
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", showWindow);
  app.whenReady().then(() => {
    // The shop page may use the camera (barcode) and clipboard; outside pages get nothing
    session.defaultSession.setPermissionRequestHandler((wc, _perm, cb) => {
      const shop = shopUrl();
      cb(Boolean(shop && isShopLink(wc.getURL(), shop)));
    });
    // First start of the installed app: start with Windows, so the counter is ready when the laptop is
    if (!store.get().firstRunDone) {
      if (app.isPackaged && process.platform === "win32") app.setLoginItemSettings({ openAtLogin: true });
      store.set({ firstRunDone: true });
    }
    buildMenu();
    createWindow();
    createTray();
    void sender.resume();
    // A backup file a day, a few minutes after start and then checked every hour
    setTimeout(() => void backups.daily(), Number(process.env.VGR_BACKUP_FIRST_MS ?? 5 * 60 * 1000));
    setInterval(() => void backups.daily(), 60 * 60 * 1000);
    // Tests: prove the updater loads inside Electron (the packaged app is the only place it runs)
    if (process.env.VGR_UPDATE_SELFTEST === "1") {
      void getUpdater().then(
        (u) => console.log(`updater-selftest: ${typeof u.checkForUpdates}`),
        (e) => console.log(`updater-selftest: failed ${e?.message ?? e}`),
      );
    }
    // New versions: look at start and every hour; install once the window has been in the tray a while
    void checkUpdates();
    setInterval(() => void checkUpdates(), 60 * 60 * 1000);
    setInterval(() => {
      if (shouldInstallNow({ updateReady: updateReady !== null, windowVisible: Boolean(win?.isVisible()), hiddenSince, now: Date.now() })) installUpdate();
    }, 30_000);
  });
  app.on("window-all-closed", () => {
    if (!tray) app.quit();
  });
  // Close the WhatsApp connection cleanly before the app ends
  app.on("before-quit", (e) => {
    if (quitting) return;
    quitting = true;
    e.preventDefault();
    void Promise.race([sender.end(false), new Promise((r) => setTimeout(r, 3000))]).finally(() => app.quit());
  });
}
