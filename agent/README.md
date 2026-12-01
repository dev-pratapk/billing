# VGR agent: automatic WhatsApp and printing

After **Save** on the bill screen, the bill goes out by itself (ADR 0018):

- **WhatsApp sender** (on a server, always on): sends the bill PDF to the customer from the shop's
  WhatsApp number, with the message from Settings as the caption.
- **Counter printer** (on the Windows counter laptop): prints the bill on the laptop's printer with no
  print window, also for bills made on a phone.

It is one program. The **login key** decides what it does. Make keys in the app:
**Settings → Automatic print & WhatsApp → Set up**. A key is shown only once.

> WhatsApp sending uses an unofficial library (Baileys), linked like WhatsApp Web. WhatsApp does
> not allow this officially and can block a number that sends too much or gets reported. The agent
> sends only bills, one every few seconds. Use a number you can afford to lose; keep the old phone
> number for personal chats.

Needs **Node.js 20 or newer**.

## WhatsApp sender on the server (Ubuntu/Debian)

```sh
sudo apt install -y nodejs npm          # or Node 20+ from nodesource
sudo useradd --system --create-home vgr
sudo mkdir -p /opt/vgr-agent && sudo cp -r agent/* agent/.env.example /opt/vgr-agent/
cd /opt/vgr-agent && sudo npm install && sudo npm run build
sudo cp .env.example .env && sudo nano .env     # VGR_URL and the WhatsApp sender key
sudo chown -R vgr:vgr /opt/vgr-agent
sudo cp vgr-whatsapp.service /etc/systemd/system/
sudo systemctl enable --now vgr-whatsapp
journalctl -u vgr-whatsapp -f                   # see what it does
```

Then in the app, **Settings → Automatic print & WhatsApp**: a QR appears under WhatsApp sender.
On the shop phone: **WhatsApp → Settings → Linked devices → Link a device** and scan it. The status
turns to **connected**. The link is kept in `whatsapp-auth/` (keep it private; deleting it unlinks).

## Counter printer on the Windows laptop

1. Install Node.js LTS from nodejs.org.
2. Copy the `agent` folder to `C:\vgr-agent`.
3. Open PowerShell in that folder and run:
   ```powershell
   npm install
   npm run build
   copy .env.example .env
   notepad .env
   ```
   Fill in `VGR_URL`, the **Counter printer** key, and `PRINTER` (the printer name exactly as in
   Windows Settings → Printers; empty = default printer).
4. Try it: `npm start`. It should say `Started as "Counter laptop" (counter printer)`. Save a bill
   with **Print bill** ticked: it prints. Stop with Ctrl+C.
5. Start it with Windows: `powershell -ExecutionPolicy Bypass -File install-windows.ps1`
   (remove with `-Remove`). Its messages go to `agent.log`.

## When something goes wrong

- Settings shows each agent as **online/off**, what it is doing, and bills it could not send or
  print, with **Try again**. Each bill page also has **Print 80 mm / Print A4 / Send on WhatsApp**.
- A job is tried up to 5 times. "Not on WhatsApp" is not retried.
- While the laptop or server is off, bills wait and go out when it comes back.
- Bills made with no internet print right away on the laptop (print window) and go on WhatsApp
  after they sync.

## Tests

`VGR_AGENT_FAKE_DIR=/some/folder npm start` writes the PDFs to that folder instead of sending or
printing (used by the app's e2e tests). `npm run typecheck` checks the code.
