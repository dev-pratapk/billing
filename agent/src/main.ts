/**
 * VGR WhatsApp sender (ADR 0018, 0019). Runs on a server; sends each bill's message with its link
 * to the customer from the shop's WhatsApp. (Printing happens in the browser on the counter laptop.)
 * The desktop app can run the same sender on the counter laptop instead (ADR 0024).
 * Settings (.env next to this program, or real environment variables):
 *   VGR_URL        the app's address, e.g. https://billing.example.com
 *   VGR_AGENT_KEY  the login key from Settings → Print & WhatsApp
 *   AUTH_DIR       where the WhatsApp link is kept; default ./whatsapp-auth
 *   WA_PAIR_PHONE  optional: the shop's WhatsApp number, to link with an 8-letter code instead of the QR
 *   VGR_AGENT_FAKE_DIR  tests only: write the messages to this folder instead of sending
 */
import { resolve } from "node:path";
import { config } from "dotenv";
import { pairPhoneFrom, startSender } from "./sender";

config({ path: resolve(process.cwd(), ".env"), quiet: true });

const URL_ = process.env.VGR_URL?.trim();
const KEY = process.env.VGR_AGENT_KEY?.trim();
if (!URL_ || !KEY) {
  console.error("Set VGR_URL and VGR_AGENT_KEY (see agent/README.md).");
  process.exit(1);
}

// The Signal library prints "Bad MAC" / "Failed to decrypt" for incoming messages we never read: hide that noise
for (const k of ["error", "log", "warn"] as const) {
  const orig = console[k].bind(console);
  console[k] = (...args: unknown[]) => {
    const first = String(args[0] ?? "");
    if (/^(Session error|Failed to decrypt|Closing (open )?session|Decrypted message with closed session)/.test(first)) return;
    orig(...args);
  };
}
const log = (m: string) => console.log(`${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}  ${m}`);

const sender = startSender({
  url: URL_,
  key: KEY,
  authDir: resolve(process.env.AUTH_DIR?.trim() || "whatsapp-auth"),
  pairPhone: pairPhoneFrom(process.env.WA_PAIR_PHONE),
  fakeDir: process.env.VGR_AGENT_FAKE_DIR?.trim() || null,
  log,
});

const quit = () => void sender.stop();
process.on("SIGINT", quit);
process.on("SIGTERM", quit);
void sender.done.then(() => {
  const refused = sender.status().refused;
  if (refused) console.error(`The app refused this sender: ${refused} Check VGR_URL and VGR_AGENT_KEY.`);
  log("Stopped");
  process.exit(refused ? 1 : 0);
});
