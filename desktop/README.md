# VGR Boutique desktop app (Windows)

A window on the shop's billing app for the counter laptop. See `docs/adr/0024-desktop-app.md`.

## Try it

```sh
cd desktop
npm install
VGR_URL=http://localhost:3000 npm start     # or no VGR_URL: the app asks for the address
xvfb-run -a npm test                        # Linux without a screen; plain `npm test` elsewhere
```

## Make the installer

On GitHub: Actions → **Desktop app** → Run workflow (type the shop address). The `.exe` is in the run's
Artifacts. On a Windows PC: `npm ci && set VGR_URL=https://… && npm run dist:win` → `release/`.

Updates: set the repository variable `VGR_UPDATE_URL` to a public folder (for example an R2 bucket with a
public address), build, and copy `release/*.exe` and `release/latest.yml` there. Installed apps pick it up
within 6 hours and switch on the next start.

## Install on the counter laptop

Run `VGR-Boutique-Setup-x.y.z.exe`. Windows may say "Windows protected your PC" (the app is not signed
yet): More info → Run anyway. Log in once; the app opens by itself when the laptop starts.

## Printers

Owner login → Settings → Print & WhatsApp → "This laptop's printers" (or App menu → Printers…; press Alt
to show the menu). Choose the 80 mm receipt printer and the A4 printer, then Test print. A size with no
printer chosen opens the normal print window.

## WhatsApp sender on this laptop

Owner login → Settings → Print & WhatsApp → WhatsApp sender → **Set up on this laptop**. Scan the QR that
shows with the shop phone (WhatsApp → Linked devices → Link a device). Keep the app open; bills saved while
it is closed go out when it is opened again. Log: `%APPDATA%\VGR Boutique\logs\whatsapp-sender.log`.

## Tray and daily backup

Closing the window keeps the app running next to the clock (the VGR icon). Right-click it to open, back
up now, open the backups folder or quit. A full backup is saved every day in
`Documents\VGR Boutique backups` while the owner is logged in (newest 30 kept).

## Update on the laptop

One time: install Git and Node.js 22, then `git clone` this repository. After that, double-click
`desktop\update-desktop.cmd`: it gets the latest code, builds the installer and installs it. Login,
printers and WhatsApp stay as they were.
