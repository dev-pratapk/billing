# 0024 Desktop app for the Windows counter laptop

Status: Accepted (D1–D4 built)

## Context
The counter laptop runs Windows and uses the app in Chrome. Pain points: printing shows the print dialog
every time (or needs Chrome started with `--kiosk-printing`), the login and the tab get closed by mistake,
nothing starts by itself when the laptop is switched on, and the WhatsApp sender (ADR 0018, 0019) needs a
separate always-on computer or VPS. The owner wants one icon that "just opens the shop".

## Decision
An **Electron thin shell** in `desktop/` (own package, own lock file, like `agent/`):
- The window loads the **live web app** (no copy of the app inside). Every app change reaches the laptop
  with no reinstall; the desktop part only changes for laptop things (printers, WhatsApp, start-up).
- **D1 (done):** one window, one copy (opening the shortcut again focuses it); login kept in the app's own
  profile; shop address from the installer (`VGR_URL` at build time) or asked once on a setup page;
  links that leave the app (wa.me, maps) open in the normal browser; a "Cannot reach the shop app" page
  that retries every 10 s; starts with Windows after the first run (menu: App → Start with Windows);
  auto-update through `electron-updater` from a public folder (`VGR_UPDATE_URL`, e.g. an R2 bucket),
  checked at start and every 6 hours, installed on the next start. Page permissions (camera for barcodes,
  clipboard) only for the shop address. The page sees only `window.vgrDesktop` (preload, context
  isolation, sandbox).
- **D2 (done):** silent print. `vgrDesktop.print(pdf, "thermal80" | "a4")` prints to the printer chosen
  once per size, through SumatraPDF (`pdf-to-printer`, unpacked from app.asar) at no scale, since the
  PDF is already the paper size. The choice is kept on the laptop and set on Settings → Print & WhatsApp
  ("This laptop's printers", with Test print; App menu → Printers… opens it). `printBlob(blob, size)`
  uses it after Save, on the bill page and for offline bills; with no printer chosen for that size, or
  when printing fails, the browser's print window opens as before. Print calls are taken only from the
  shop address. Labels keep the print window (the label printer and paper vary).
- **D3:** WhatsApp sender inside the app, reusing `agent/src` (Baileys, the job claim loop, the pacing).
  Link by QR or 8-letter code in the app. The claim SQL (ADR 0018) already stops double sends, so a VPS
  sender can run as well later. Runs only while the laptop is on; bills saved while it is off go out
  when it is next opened.
- **D4 (done):**
  - **Tray:** closing the window hides it; the app stays next to the clock (WhatsApp keeps sending, the
    next bill opens at once). The tray menu shows WhatsApp and backup status, Back up now, Open backups
    folder, Quit. Opening the shortcut again shows the window. First close shows a one-time hint.
  - **Daily backup file:** once a day while the app is open, the same full backup zip as Settings →
    Export & backup is saved in `Documents\VGR Boutique backups`, newest 30 kept. It uses the window's
    login, so it only works with the owner logged in (staff: 403, tried again an hour later). It also
    clears the Dashboard backup reminder. Settings → Export & backup shows "Backup on this laptop"
    (last backup, Back up now, Open folder) inside the desktop app.
  - **`desktop/update-desktop.cmd`:** double-click on the laptop: git pull, npm ci, build the installer,
    close the app, install silently and open it again. Needs Git, Node.js 22 and the repository cloned.
  - Cash drawer later, once the printer's drawer port is confirmed.
- Installer: NSIS one-click, per user (no admin needed), desktop and Start-menu shortcuts. Built on
  Windows by the hand-started GitHub Actions workflow `.github/workflows/desktop.yml`; on Linux only the
  zip / unpacked build works (NSIS needs Wine).

## Rejected
- **Tauri:** smaller installer, but uses the system WebView2 and Rust; the WhatsApp sender is Node
  (Baileys) and would need a sidecar process anyway. Electron runs it in the main process.
- **Bundling the Next.js app inside:** the app needs the server (Neon, R2, bill numbers), so a local copy
  gains nothing and every change would need a new installer.
- **Printing the PDF from a hidden Electron window (`webContents.print({ silent: true })`):** Chromium's
  PDF viewer prints blank pages when silent; SumatraPDF is the known-good path on Windows.
- **Chrome `--kiosk-printing` shortcut:** prints to the default printer only, so 80 mm and A4 cannot both
  be silent; easy to lose when Chrome updates its shortcut.
- **GitHub Releases for updates:** the code repository is private; the updater would need a token on
  every laptop.

## Consequences
- Installer about 100 MB (Chromium inside). Unsigned for now: Windows SmartScreen shows "More info → Run
  anyway" on first install; a code-signing certificate removes that later.
- Tests: `cd desktop && npm install && xvfb-run -a npm test` starts the real app against a local server
  (address, outside links, setup page, no-connection page, printing to the chosen printer through
  `VGR_PRINT_FAKE_DIR`; the sender against a small stand-in agent API with `VGR_AGENT_FAKE_DIR`; the
  backup with owner / staff logins and `VGR_BACKUP_DIR`; the tray keeping the app open). Not part of `scripts/verify.sh` (separate
  install, needs a display).
- The phone keeps using the PWA; nothing changes there.
