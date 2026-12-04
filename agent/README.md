# VGR WhatsApp sender

> Easier for one shop: run the sender inside the desktop app on the counter laptop (`desktop/`, ADR 0024),
> Settings → Print & WhatsApp → "Set up on this laptop". This program is for running it on a server.

After **Save** on the bill screen, the customer gets a WhatsApp message from the shop number with
the bill link (ADR 0018, 0019). They open the link to see or download the bill PDF. This program
sends those messages. It runs on a server that is always on (a small VPS).

Printing does not need this program: with **Print bill** ticked, the bill prints on the counter
laptop right after Save. See **Settings → Automatic print & WhatsApp → Printing** for printing with
no print window (Chrome `--kiosk-printing`).

> WhatsApp sending uses an unofficial library (Baileys), linked like WhatsApp Web. WhatsApp does
> not allow this officially and can block a number that sends too much or gets reported. This
> program sends only bill messages, one every few seconds. Use the shop's own number, not a
> personal one.

Needs **Node.js 20 or newer**.

## Set up on the server (Ubuntu/Debian)

1. In the app: **Settings → Automatic print & WhatsApp → WhatsApp sender → Set up**. Copy the key
   (it is shown only once).
2. On the server:
   ```sh
   sudo apt install -y nodejs npm          # or Node 20+ from nodesource
   sudo useradd --system --create-home vgr
   sudo mkdir -p /opt/vgr-agent && sudo cp -r agent/* agent/.env.example /opt/vgr-agent/
   cd /opt/vgr-agent && sudo npm install && sudo npm run build
   sudo cp .env.example .env && sudo nano .env     # VGR_URL and the key
   sudo chown -R vgr:vgr /opt/vgr-agent
   sudo cp vgr-whatsapp.service /etc/systemd/system/
   sudo systemctl enable --now vgr-whatsapp
   journalctl -u vgr-whatsapp -f                   # see what it does
   ```
3. Back in the app, Settings shows a QR under WhatsApp sender. On the shop phone: **WhatsApp →
   Settings → Linked devices → Link a device**, scan it. The status turns to **connected**.
   The link is kept in `whatsapp-auth/` (keep it private; deleting it unlinks).
   Scanning far from the server? Put the shop number in `.env` as `WA_PAIR_PHONE=98XXXXXXXX` and
   restart: Settings (and the log) then also show an 8-letter code. On the phone: **Linked devices →
   Link a device → Link with phone number instead**, and type the code.

## The message

The message is the WhatsApp message in **Settings → Shop details**, with `{name}`, `{invoice_no}`,
`{grand_total}` and `{bill_link}` filled in. If the message has no `{bill_link}`, the link is added
at the end.

## When something goes wrong

- Settings shows the sender as online/off, linked or waiting for the QR, bills waiting, and bills it
  could not send, with **Try again**. Each bill page has **WhatsApp again (automatic)**.
- A message is tried up to 5 times. "Not on WhatsApp" is not retried.
- While the server is off, messages wait and go out when it is back. Bills made with no internet
  are sent after they sync.

## Tests

`VGR_AGENT_FAKE_DIR=/some/folder npm start` writes the messages to `whatsapp.log` in that folder
instead of sending (used by the app's e2e tests). `npm run typecheck` checks the code.
