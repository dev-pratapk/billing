/** Settings kept on the laptop, in the app's user-data folder. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type Settings = { shopUrl: string | null; firstRunDone: boolean };

export class Store {
  private data: Settings;
  constructor(private readonly file: string) {
    let d: Partial<Settings> = {};
    try {
      d = JSON.parse(readFileSync(file, "utf8")) as Partial<Settings>;
    } catch {
      // first start or a damaged file: start clean
    }
    this.data = { shopUrl: typeof d.shopUrl === "string" ? d.shopUrl : null, firstRunDone: d.firstRunDone === true };
  }
  get(): Settings {
    return { ...this.data };
  }
  set(patch: Partial<Settings>) {
    this.data = { ...this.data, ...patch };
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }
}
