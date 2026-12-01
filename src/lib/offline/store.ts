/**
 * The laptop's offline store in IndexedDB (ADR 0007). Browser only.
 * - kv: device, snapshot, reserved number blocks, used numbers
 * - outbox: bills made offline, until the server confirms them
 * Taking a number and storing its bill happen in ONE transaction, so a crash can never leave
 * a used number without its bill, or a bill without its number.
 */
import { nextSeq } from "./numbers";
import { formatInvoiceNo, type NumberBlock, type OfflineBill, type Snapshot } from "./types";

const DB_NAME = "vgr-offline";
const DB_VERSION = 1;

export type Device = { id: string; name: string };
export type OutboxEntry = {
  clientId: string;
  bill: OfflineBill;
  savedAt: string;
  attempts: number;
  lastError: string | null;
  /** The server refused it for a reason a retry won't fix. Shown to staff; never deleted silently. */
  stuck: boolean;
};

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("This browser cannot store bills offline."));
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      if (!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox", { keyPath: "clientId" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error("Could not open the offline store."));
    };
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Offline store write failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Offline store write was cancelled."));
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await open();
  return request(db.transaction("kv").objectStore("kv").get(key)) as Promise<T | undefined>;
}

async function kvSet(key: string, value: unknown): Promise<void> {
  const db = await open();
  const tx = db.transaction("kv", "readwrite");
  tx.objectStore("kv").put(value, key);
  await done(tx);
}

export const getDevice = () => kvGet<Device>("device");
export const getSnapshot = () => kvGet<Snapshot>("snapshot");
export const saveSnapshot = (s: Snapshot) => kvSet("snapshot", s);
export const getBlocks = async () => (await kvGet<NumberBlock[]>("blocks")) ?? [];
export const getUsedSeqs = async () => (await kvGet<number[]>("used")) ?? [];

/** Set up this laptop (after the server created the device). */
export async function setDevice(device: Device, blocks: NumberBlock[]): Promise<void> {
  const db = await open();
  const tx = db.transaction("kv", "readwrite");
  const kv = tx.objectStore("kv");
  kv.put(device, "device");
  kv.put(blocks, "blocks");
  kv.put([], "used");
  await done(tx);
}

export async function addBlock(block: NumberBlock): Promise<void> {
  const db = await open();
  const tx = db.transaction("kv", "readwrite");
  const kv = tx.objectStore("kv");
  const blocks = ((await request(kv.get("blocks"))) as NumberBlock[] | undefined) ?? [];
  if (!blocks.some((b) => b.blockId === block.blockId)) kv.put([...blocks, block], "blocks");
  await done(tx);
}

/**
 * Takes the next reserved number and stores the bill in the outbox, in one transaction.
 * `build` gets the number and returns the finished bill. Throws when no numbers are left.
 */
export async function saveOfflineBill(build: (seq: number, invoiceNo: string) => OfflineBill): Promise<OfflineBill> {
  const db = await open();
  const tx = db.transaction(["kv", "outbox"], "readwrite");
  const kv = tx.objectStore("kv");
  const blocks = ((await request(kv.get("blocks"))) as NumberBlock[] | undefined) ?? [];
  const used = ((await request(kv.get("used"))) as number[] | undefined) ?? [];
  const next = nextSeq(blocks, used);
  if (!next) {
    tx.abort();
    throw new Error("No offline bill numbers left. Connect to the internet to get more.");
  }
  const bill = build(next.seq, formatInvoiceNo(next.block.prefix, next.seq));
  kv.put([...used, next.seq], "used");
  const entry: OutboxEntry = { clientId: bill.clientId, bill, savedAt: new Date().toISOString(), attempts: 0, lastError: null, stuck: false };
  tx.objectStore("outbox").put(entry);
  await done(tx);
  return bill;
}

/** Waiting bills, oldest first. */
export async function listOutbox(): Promise<OutboxEntry[]> {
  const db = await open();
  const all = (await request(db.transaction("outbox").objectStore("outbox").getAll())) as OutboxEntry[];
  return all.sort((a, b) => a.bill.createdAt.localeCompare(b.bill.createdAt) || a.bill.seq - b.bill.seq);
}

/** Only after the server confirmed the bill. */
export async function removeFromOutbox(clientId: string): Promise<void> {
  const db = await open();
  const tx = db.transaction("outbox", "readwrite");
  tx.objectStore("outbox").delete(clientId);
  await done(tx);
}

export async function noteAttempt(clientId: string, error: string, stuck: boolean): Promise<void> {
  const db = await open();
  const tx = db.transaction("outbox", "readwrite");
  const store = tx.objectStore("outbox");
  const entry = (await request(store.get(clientId))) as OutboxEntry | undefined;
  if (entry) store.put({ ...entry, attempts: entry.attempts + 1, lastError: error, stuck });
  await done(tx);
}

/** Forget this laptop's offline set-up. Refuses while bills are waiting. */
export async function clearDevice(): Promise<void> {
  if ((await listOutbox()).length > 0) throw new Error("Bills are still waiting on this laptop. Sync them first.");
  const db = await open();
  const tx = db.transaction("kv", "readwrite");
  tx.objectStore("kv").clear();
  await done(tx);
}
