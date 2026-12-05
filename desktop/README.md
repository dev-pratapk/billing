# VGR Boutique desktop app (Windows)

A window on the shop's billing app for the counter laptop. See `docs/adr/0024-desktop-app.md`.

## Try it

```sh
cd desktop
npm install
VGR_URL=http://localhost:3000 npm start     # or no VGR_URL: the app asks for the address
xvfb-run -a npm test                        # Linux without a screen; plain `npm test` elsewhere
```

## Make the installer and updates

The pipeline does it (ADR 0025, `docs/deploy.md`): every push to `main` that changes the desktop app
publishes a new version to the public releases repository, and installed apps update themselves (in the
tray, never during a bill).

By hand, one command on Windows, Linux or macOS (no Wine needed); the pipeline runs the same script:

```bash
node make-exe.mjs                                   # → release/VGR-Boutique-Setup-x.y.z.exe
node make-exe.mjs --url https://<shop address>      # the app opens this address without asking
node make-exe.mjs --publish                         # also publish it (GH_TOKEN + DESKTOP_RELEASES_REPO)
```

Installed apps look for updates in `dev-pratapk/vgr-desktop-releases` unless `--repo owner/name` or
`DESKTOP_RELEASES_REPO` says otherwise.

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
