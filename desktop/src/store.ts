/** Settings kept on the laptop, in the app's user-data folder. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type Printers = { thermal80: string | null; a4: string | null };
export type Settings = { shopUrl: string | null; firstRunDone: boolean; printers: Printers };

export class Store {
  private data: Settings;
  constructor(private readonly file: string) {
    let d: Partial<Settings> = {};
    try {
      d = JSON.parse(readFileSync(file, "utf8")) as Partial<Settings>;
    } catch {
      // first start or a damaged file: start clean
    }
    const str = (v: unknown) => (typeof v === "string" && v ? v : null);
    this.data = {
      shopUrl: str(d.shopUrl),
      firstRunDone: d.firstRunDone === true,
      printers: { thermal80: str(d.printers?.thermal80), a4: str(d.printers?.a4) },
    };
  }
  get(): Settings {
    return { ...this.data, printers: { ...this.data.printers } };
  }
  set(patch: Partial<Settings>) {
    this.data = { ...this.data, ...patch };
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }
}
