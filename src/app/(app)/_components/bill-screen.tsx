"use client";

import { useConfirm } from "@/components/confirm";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Camera, Minus, Pause, Plus, Search, ScanBarcode, Trash2, Volume2, VolumeX } from "lucide-react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { calcBill, type LineInput } from "@/lib/billing/calc";
import { formatPaise, paiseToDbString, parsePercentToBasis, parseRupeesToPaise } from "@/lib/billing/money";
import { checkSplit, PAY_MODES, payModeLabel, splitParts, type PayMode, type Payment } from "@/lib/billing/payments";
import type { CustomerLookup, SellableVariant } from "@/lib/billing/queries";
import { normalisePhone } from "@/lib/phone";
import { useRouter } from "next/navigation";
import { refundFor } from "@/lib/returns/calc";
import { loadQuickItems, lookupCustomer, saveBill, scanCode, searchItems } from "../_actions/billing";
import { playScan, setSound, soundServerSnapshot, soundSnapshot, subscribeSound } from "@/lib/billing/sound";
import { saveExchange } from "../_actions/exchange";
import { useOffline } from "@/components/offline-status";
import { markOffline, runOnce, snapshotTooOld } from "@/lib/offline/engine";
import { localLookup, localScan, localSearch } from "@/lib/offline/local-source";
import { OfflineBillDoneLazy } from "@/components/offline-bill-done-lazy";
import type { OfflineBill } from "@/lib/offline/types";
import * as offlineStore from "@/lib/offline/store";
import { afterSaveServerSnapshot, afterSaveSnapshot, setAfterSave, subscribeAfterSave } from "@/lib/billing/after-save";
import { dropHeld, heldServerSnapshot, heldSnapshot, holdBill, subscribeHeld, takeHeld } from "@/lib/billing/held";

const heldWhen = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

type CartLine = {
  key: string;
  variantId: string | null;
  itemName: string;
  sku: string | null;
  stockQty: number | null;
  mrp: string; // rupees as typed, "" = none
  qty: number;
  rate: string; // rupees as typed
  discountType: "amount" | "percent";
  discountValue: string; // as typed
  /** Selling price when the item was added (rupees), for the offline price check. */
  listPrice: string | null;
};

type PaymentMode = "cash" | "upi" | "card" | "mixed";

/** The bill just saved, shown in a strip above the next bill (no separate success page, ADR 0018). */
type LastBill = {
  invoiceId: string | null;
  invoiceNo: string;
  grandTotal: number;
  offline: boolean;
  printed: "queued" | "here" | "failed" | null;
  whatsapp: boolean;
  noPhoneForWhatsApp: boolean;
  negativeStock: { sku: string; productName: string; stockQty: number }[];
};

/** An exchange starts from a paid bill: these items can come back, and the customer is fixed (ADR 0012). */
export type ExchangeSource = {
  invoiceId: string;
  invoiceNo: string;
  items: { id: string; name: string; qty: number; returnedQty: number; lineTotalPaise: number }[];
  grandTotalPaise: number;
  subtotalPaise: number;
  customer: { name: string | null; phone: string } | null;
};

let keySeq = 0;
const newKey = () => `l${++keySeq}`;

/** Turns what is on screen into calc.ts input. Throws a plain message for a bad value. */
function toCalcLine(l: CartLine): LineInput {
  const rate = parseRupeesToPaise(l.rate);
  if (rate === null) throw new Error(`Rate of "${l.itemName}" is not a valid amount`);
  const mrp = l.mrp.trim() === "" ? null : parseRupeesToPaise(l.mrp);
  if (l.mrp.trim() !== "" && mrp === null) throw new Error(`MRP of "${l.itemName}" is not a valid amount`);
  const dv = l.discountValue.trim();
  let discountValue = 0;
  if (dv !== "" && dv !== "0") {
    const units = l.discountType === "percent" ? parsePercentToBasis(dv) : parseRupeesToPaise(dv);
    if (units === null) throw new Error(`Discount on "${l.itemName}" is not valid`);
    discountValue = units;
  }
  return {
    qty: l.qty,
    rate,
    mrp,
    discountType: discountValue === 0 ? null : l.discountType,
    discountValue,
  };
}

const inr = (paise: number) => formatPaise(paise);

export function BillScreen({ exchange, localOnly = false }: { exchange?: ExchangeSource; localOnly?: boolean } = {}) {
  const router = useRouter();
  const off = useOffline();
  // One id per bill: a retried save (online, or later from the laptop) never makes a second bill
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const confirm = useConfirm();

  // Bill on the laptop when it is set up and the server can't be reached (never for an exchange)
  const local = !exchange && (localOnly || (off.configured && (off.online === false || (typeof navigator !== "undefined" && !navigator.onLine))));
  /** Server call, or the laptop copy when offline. A failed server call on a set-up laptop falls back to the copy. */
  async function read<T>(server: () => Promise<T>, laptop: () => Promise<T>): Promise<T> {
    if (local) return laptop();
    try {
      return await server();
    } catch (err) {
      if (off.configured && !exchange) {
        markOffline();
        return laptop();
      }
      throw err;
    }
  }
  const [retQty, setRetQty] = useState<Record<string, number>>({});
  const [retNote, setRetNote] = useState("");
  // Credit for the items coming back: their paid share on the original bill
  const credit = useMemo(() => {
    if (!exchange) return 0;
    return exchange.items.reduce((sum, it) => {
      const q = retQty[it.id] ?? 0;
      return q > 0
        ? sum + refundFor({ lineTotal: it.lineTotalPaise, qty: it.qty, returnQty: q, grandTotal: exchange.grandTotalPaise, subtotal: exchange.subtotalPaise })
        : sum;
    }, 0);
  }, [exchange, retQty]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [scan, setScan] = useState("");
  const [scanMiss, setScanMiss] = useState<string | null>(null);
  const soundOn = useSyncExternalStore(subscribeSound, soundSnapshot, soundServerSnapshot);
  // One-tap tiles for an empty bill: what sold recently (online only)
  const [quick, setQuick] = useState<SellableVariant[]>([]);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<SellableVariant[]>([]);
  const [phone, setPhone] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [walkIn, setWalkIn] = useState(false);
  const [lookup, setLookup] = useState<CustomerLookup | null>(null);
  const [billDiscountType, setBillDiscountType] = useState<"amount" | "percent">("amount");
  const [billDiscountValue, setBillDiscountValue] = useState("");
  const [payment, setPayment] = useState<PaymentMode>("cash");
  // Bills put aside on this device (P8-11)
  const held = useSyncExternalStore(subscribeHeld, heldSnapshot, heldServerSnapshot);
  const [showHeld, setShowHeld] = useState(false);
  // Split payment: rupees typed per mode (ADR 0017)
  const [split, setSplit] = useState<Record<PayMode, string>>({ cash: "", upi: "", card: "" });
  const [error, setError] = useState<string | null>(null);
  const [lastBill, setLastBill] = useState<LastBill | null>(null);
  // Saved bills being printed here and stored for the WhatsApp link, in the background (ADR 0019)
  const [afterJobs, setAfterJobs] = useState<{ invoiceId: string; invoiceNo: string; print: "a4" | "thermal80" | null; thenHome: boolean }[]>([]);
  // An offline bill being printed on this laptop (through the offline screen's cached code)
  const [offlinePrint, setOfflinePrint] = useState<{ bill: OfflineBill; size: "a4" | "thermal80" } | null>(null);
  const after = useSyncExternalStore(subscribeAfterSave, afterSaveSnapshot, afterSaveServerSnapshot);
  // Print tick for this bill only, once someone taps it. Until then: ticked when the bill has no
  // customer phone (nothing goes on WhatsApp, so the customer needs paper), else the device setting.
  const [printOverride, setPrintOverride] = useState<boolean | null>(null);
  const [saving, startSave] = useTransition();
  const [cameraOpen, setCameraOpen] = useState(false);
  const [, startScan] = useTransition();

  const scanRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const latestPhone = useRef("");

  // Totals, live. Any bad value shows as a plain message instead of a number.
  const totals = useMemo(() => {
    try {
      if (cart.length === 0) return { ok: false as const, error: null };
      const bdv = billDiscountValue.trim();
      const bd = bdv === "" || bdv === "0" ? null : billDiscountType === "percent" ? parsePercentToBasis(bdv) : parseRupeesToPaise(bdv);
      if (bd === null && bdv !== "" && bdv !== "0") return { ok: false as const, error: "Bill discount is not valid" };
      const calc = calcBill({
        items: cart.map(toCalcLine),
        billDiscountType: bd ? billDiscountType : null,
        billDiscountValue: bd ?? 0,
      });
      return { ok: true as const, calc };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : "Check the bill" };
    }
  }, [cart, billDiscountType, billDiscountValue]);

  const noPhone = exchange ? !exchange.customer : walkIn || !normalisePhone(phone.trim());
  const printOn = printOverride ?? (noPhone ? true : after.print);

  /** Looks up the customer once 10 digits are typed. Only the latest number's answer is used. */
  function onPhoneChange(value: string) {
    setPhone(value);
    const p = normalisePhone(value);
    latestPhone.current = p ?? "";
    if (!p) {
      setLookup(null);
      return;
    }
    read(() => lookupCustomer(p), () => localLookup(p)).catch(() => null).then((res) => {
      if (!res) return;
      if (!res.ok || latestPhone.current !== p) return;
      setLookup(res.customer);
      const found = res.customer?.found ? res.customer : null;
      if (found?.name) setCustomerName((name) => name || found.name || "");
    });
  }

  // Search with a short pause after typing
  useEffect(() => {
    const t = setTimeout(() => {
      if (!search.trim()) {
        setResults([]);
        return;
      }
      read(() => searchItems(search), () => localSearch(search))
        .then((r) => r.ok && setResults(r.items))
        .catch(() => setError("Could not search. Check the internet."));
    }, 250);
    return () => clearTimeout(t);
    // read() only changes with `local` and off.configured, which are listed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, local, off.configured]);

  // Keyboard shortcuts (desktop): F2 scan, F4 customer, F8 save, Esc clear
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "F2") {
        e.preventDefault();
        scanRef.current?.focus();
      } else if (e.key === "F4") {
        e.preventDefault();
        phoneRef.current?.focus();
      } else if (e.key === "F8") {
        e.preventDefault();
        save();
      } else if (e.key === "Escape") {
        const target = e.target as HTMLElement;
        if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
        if (cart.length === 0) clearAll();
        else void confirm({ title: "Clear this bill?", description: "All items on the screen are taken off.", confirmLabel: "Clear bill", destructive: true }).then((ok) => ok && clearAll());
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (exchange || localOnly) return;
    let live = true;
    loadQuickItems()
      .then((r) => {
        if (live && r.ok) setQuick(r.items);
      })
      .catch(() => undefined); // offline or a slow start: the tiles are a bonus
    return () => {
      live = false;
    };
  }, [exchange, localOnly]);

  function addVariant(v: SellableVariant) {
    setScanMiss(null);
    setError(null);
    setCart((c) => {
      const existing = c.find((l) => l.variantId === v.variantId);
      if (existing) {
        const next = c.map((l) => (l.variantId === v.variantId ? { ...l, qty: l.qty + 1 } : l));
        const line = next.find((l) => l.variantId === v.variantId)!;
        if (line.stockQty !== null && line.qty > line.stockQty) {
          toast.warning(`Only ${line.stockQty} in stock. Sale goes ahead, stock will show negative.`);
        }
        return next;
      }
      return [
        ...c,
        {
          key: newKey(),
          variantId: v.variantId,
          itemName: [v.productName, v.color, v.size].filter(Boolean).join(" · "),
          sku: v.sku,
          stockQty: v.stockQty,
          mrp: v.mrp ?? "",
          qty: 1,
          rate: v.sellingPrice,
          discountType: "amount",
          discountValue: "",
          listPrice: v.sellingPrice,
        },
      ];
    });
    setSearch("");
    setResults([]);
    scanRef.current?.focus();
  }

  function onCameraCode(code: string) {
    setCameraOpen(false);
    setScan(code);
    startScan(async () => {
      const res = await read(() => scanCode(code), () => localScan(code)).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Could not look up the code." }));
      if (!res.ok) return setError(res.error);
      if (res.item) {
        playScan("ok");
        addVariant(res.item);
      } else {
        playScan("miss");
        setScanMiss(code);
      }
    });
  }

  function onScan(e: React.FormEvent) {
    e.preventDefault();
    const code = scan.trim();
    if (!code) return;
    setScan("");
    startScan(async () => {
      const res = await read(() => scanCode(code), () => localScan(code)).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Could not look up the code." }));
      if (!res.ok) return setError(res.error);
      if (res.item) {
        playScan("ok");
        addVariant(res.item);
      } else {
        playScan("miss");
        setScanMiss(code);
      }
      scanRef.current?.focus();
    });
  }

  function updateLine(key: string, patch: Partial<CartLine>) {
    setCart((c) => c.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function removeLine(key: string) {
    setCart((c) => c.filter((l) => l.key !== key));
  }

  function addManual() {
    setCart((c) => [
      ...c,
      {
        key: newKey(),
        variantId: null,
        itemName: "Custom item",
        sku: null,
        stockQty: null,
        mrp: "",
        qty: 1,
        rate: "",
        discountType: "amount",
        discountValue: "",
        listPrice: null,
      },
    ]);
  }

  function clearAll() {
    setCart([]);
    setScan("");
    setScanMiss(null);
    setSearch("");
    setResults([]);
    setPhone("");
    setCustomerName("");
    setWalkIn(false);
    setLookup(null);
    setBillDiscountValue("");
    setBillDiscountType("amount");
    setPayment("cash");
    setSplit({ cash: "", upi: "", card: "" });
    setError(null);
    setPrintOverride(null);
    setClientId(crypto.randomUUID());
    scanRef.current?.focus();
  }

  /** Puts this bill aside (on this device) and clears the screen for the next customer. */
  function hold(): boolean {
    if (cart.length === 0) return false;
    const c = totals.ok && "calc" in totals ? totals.calc : null;
    const who = walkIn ? "Walk-in" : customerName.trim() || phone.trim();
    try {
      holdBill<CartLine>({
        cart,
        phone,
        customerName,
        walkIn,
        billDiscountType,
        billDiscountValue,
        summary: [`${cart.length} item${cart.length === 1 ? "" : "s"}`, c ? inr(c.grandTotal) : null, who || null].filter(Boolean).join(" · "),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not hold the bill.");
      return false;
    }
    clearAll();
    return true;
  }

  /** Brings a held bill back. A bill on the screen is held first, so nothing is lost. */
  function resume(id: string) {
    if (cart.length > 0 && !hold()) return;
    const b = takeHeld<CartLine>(id);
    if (!b) return;
    setCart(b.cart);
    setPhone(b.phone);
    setCustomerName(b.customerName);
    setWalkIn(b.walkIn);
    setBillDiscountType(b.billDiscountType);
    setBillDiscountValue(b.billDiscountValue);
    setShowHeld(false);
    toast.success("Held bill is back. Check and save it.");
  }

  function save() {
    if (saving) return;
    setError(null);
    if (cart.length === 0) return setError("Add at least one item first.");
    if (!totals.ok || !("calc" in totals)) return setError(totals.error ?? "Check the bill.");

    const calc = totals.calc;
    if (exchange && credit === 0) return setError("Pick the items coming back first.");
    const phoneDigits = exchange ? "" : walkIn ? "" : phone.trim();
    if (phoneDigits && !normalisePhone(phoneDigits)) return setError("Customer phone: type 10 digits, or tick Walk-in.");
    let parts: Payment[] = [];
    if (payment === "mixed") {
      const typed = Object.fromEntries(PAY_MODES.map((m) => [m, split[m].trim() === "" ? 0 : parseRupeesToPaise(split[m])])) as Record<PayMode, number | null>;
      if (PAY_MODES.some((m) => typed[m] === null)) return setError("Split: type amounts like 500 or 500.50.");
      parts = splitParts(typed as Record<PayMode, number>);
      const problem = checkSplit(parts, calc.grandTotal);
      if (problem) return setError(problem);
    }
    const bdv = billDiscountValue.trim();
    const billDiscountValueSend = bdv === "" ? "0" : bdv;

    const items = cart.map((l) => {
      const dv = l.discountValue.trim();
      return {
        variantId: l.variantId,
        itemName: l.itemName,
        mrp: l.mrp.trim() === "" ? null : l.mrp.trim(),
        qty: l.qty,
        rate: l.rate.trim(),
        discountType: dv === "" || dv === "0" ? null : l.discountType,
        discountValue: dv === "" ? "0" : dv,
      };
    });

    const billInput = {
      clientId,
      items,
      customerPhone: phoneDigits,
      customerName: walkIn || exchange ? "" : customerName.trim(),
      billDiscountType: bdv === "" || bdv === "0" ? null : billDiscountType,
      billDiscountValue: billDiscountValueSend,
      paymentMode: payment,
      payments: payment === "mixed" ? parts.map((p) => ({ mode: p.mode, amount: paiseToDbString(p.amount) })) : undefined,
      send: { whatsapp: after.whatsapp },
      shown: {
        subtotal: paiseToDbString(calc.subtotal),
        grandTotal: paiseToDbString(calc.grandTotal),
        roundOff: paiseToDbString(calc.roundOff),
        billDiscountAmount: paiseToDbString(calc.billDiscountAmount),
        saved: paiseToDbString(calc.saved),
      },
    };

    if (local) {
      startSave(async () => {
        try {
          const snap = await offlineStore.getSnapshot();
          if (!snap || snapshotTooOld(snap.takenAt)) {
            return setError("The laptop copy of products is more than a day old. Connect to the internet to bill.");
          }
          const phoneSaved = phoneDigits ? normalisePhone(phoneDigits) : null;
          const device = await offlineStore.getDevice();
          if (!device) return setError("This laptop is not set up for offline billing.");
          const bill = await offlineStore.saveOfflineBill((seq, invoiceNo) => ({
            clientId,
            deviceId: device.id,
            seq,
            invoiceNo,
            createdAt: new Date().toISOString(),
            userId: snap.user.id,
            customer: phoneSaved ? { phone: phoneSaved, name: customerName.trim() || null } : null,
            items: cart.map((l, i) => {
              const c = calc.lines[i];
              return {
                variantId: l.variantId,
                itemName: l.itemName,
                mrp: c.mrp,
                qty: c.qty,
                rate: c.rate,
                discountType: c.discountType,
                discountValue: c.discountValue,
                snapshotPrice: l.variantId && l.listPrice ? parseRupeesToPaise(l.listPrice) : null,
                discountAmount: c.discountAmount,
                lineTotal: c.lineTotal,
              };
            }),
            billDiscountType: bdv === "" || bdv === "0" ? null : billDiscountType,
            billDiscountValue:
              bdv === "" || bdv === "0" ? 0 : ((billDiscountType === "percent" ? parsePercentToBasis(bdv) : parseRupeesToPaise(bdv)) ?? 0),
            paymentMode: payment,
            payments: payment === "mixed" ? parts : undefined,
            send: { whatsapp: after.whatsapp && Boolean(phoneSaved) },
            subtotal: calc.subtotal,
            billDiscountAmount: calc.billDiscountAmount,
            roundOff: calc.roundOff,
            grandTotal: calc.grandTotal,
          }));
          // Printed here and now, like online bills (ADR 0019)
          if (printOn) setOfflinePrint({ bill, size: "thermal80" });
          setLastBill({
            invoiceId: null,
            invoiceNo: bill.invoiceNo,
            grandTotal: bill.grandTotal,
            offline: true,
            printed: printOn ? "queued" : null,
            whatsapp: Boolean(bill.send?.whatsapp),
            noPhoneForWhatsApp: after.whatsapp && !phoneSaved,
            negativeStock: [],
          });
          toast.success(`${bill.invoiceNo} saved on this laptop`);
          clearAll();
          void runOnce();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not save the bill on this laptop.");
        }
      });
      return;
    }

    startSave(async () => {
      let res;
      try {
        res = exchange
          ? await saveExchange({ invoiceId: exchange.invoiceId, quantities: retQty, note: retNote, bill: billInput })
          : await saveBill(billInput);
      } catch {
        // No answer from the server. The bill keeps its id, so saving again can never make two bills.
        if (off.configured && !exchange) {
          markOffline();
          return setError("Could not reach the server. Tap Save again to keep this bill on the laptop.");
        }
        return setError("Could not reach the server. Check the internet and tap Save again.");
      }
      if (!res.ok) return setError(res.error);
      const job = { invoiceId: res.invoiceId, invoiceNo: res.invoiceNo, print: printOn ? ("thermal80" as const) : null, thenHome: Boolean(exchange) };
      setAfterJobs((js) => [...js, job]);
      if (exchange && "difference" in res) {
        // Back to a new bill once the exchange bill is printed and stored
        const d = Math.round(Number(res.difference) * 100);
        toast.success(d >= 0 ? `Exchange saved. Customer pays ${inr(d)}.` : `Exchange saved. Give back ${inr(-d)}.`);
        return;
      }
      // No success page: the next bill starts straight away; this one shows in the strip above
      setLastBill({
        invoiceId: res.invoiceId,
        invoiceNo: res.invoiceNo,
        grandTotal: Math.round(Number(res.grandTotal) * 100),
        offline: false,
        printed: printOn ? "queued" : null,
        whatsapp: Boolean(res.queued?.whatsapp),
        noPhoneForWhatsApp: after.whatsapp && !res.queued?.whatsapp,
        negativeStock: res.negativeStock,
      });
      toast.success(`${res.invoiceNo} saved`);
      clearAll();
    });
  }

  const calc = totals.ok && "calc" in totals ? totals.calc : null;
  // In an exchange the big number is what changes hands: new bill minus credit
  const due = calc ? calc.grandTotal - credit : -credit;
  const bigLabel = exchange ? (due >= 0 ? "Customer pays" : "Give back") : "Grand total";
  const bigValue = exchange ? inr(Math.abs(due)) : calc ? inr(calc.grandTotal) : "₹0.00";
  const saveLabel = exchange ? "Save exchange" : "Save bill";
  const canSave = !saving && cart.length > 0 && Boolean(calc) && (!exchange || credit > 0);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_320px] lg:grid-cols-[1fr_340px]">
      {cameraOpen && (
        <CameraScanner onCode={onCameraCode} onClose={() => setCameraOpen(false)} />
      )}
      <div className="min-w-0 space-y-3">
        {lastBill && <LastBillStrip bill={lastBill} onClose={() => setLastBill(null)} />}
        {afterJobs.map((j) => (
          <AfterSaveLazy
            key={j.invoiceId}
            invoiceId={j.invoiceId}
            print={j.print}
            onDone={({ printed }) => {
              if (printed !== null) setLastBill((lb) => (lb && lb.invoiceNo === j.invoiceNo ? { ...lb, printed: printed ? "here" : "failed" } : lb));
              setAfterJobs((js) => js.filter((x) => x.invoiceId !== j.invoiceId));
              if (j.thenHome) router.push("/");
            }}
          />
        ))}
        {offlinePrint && (
          <OfflineBillDoneLazy
            key={offlinePrint.bill.clientId}
            printBill={offlinePrint.bill}
            size={offlinePrint.size}
            onPrinted={(ok) => {
              const no = offlinePrint.bill.invoiceNo;
              setLastBill((lb) => (lb && lb.invoiceNo === no ? { ...lb, printed: ok ? "here" : "failed" } : lb));
              setOfflinePrint(null);
            }}
          />
        )}
        {error && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 font-medium text-destructive">
            {error}
          </p>
        )}

        {exchange && (
          <section aria-label="Coming back" className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Coming back from {exchange.invoiceNo}</h2>
              <span className="text-base">Credit <span className="font-semibold tabular-nums">{inr(credit)}</span></span>
            </div>
            <ul className="divide-y rounded-lg border bg-background">
              {exchange.items.filter((it) => it.qty - it.returnedQty > 0).map((it) => {
                const left = it.qty - it.returnedQty;
                const q = retQty[it.id] ?? 0;
                const set = (n: number) => setRetQty((r) => ({ ...r, [it.id]: Math.min(Math.max(0, n), left) }));
                return (
                  <li key={it.id} className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="truncate text-base">{it.name}</p>
                      <p className="text-sm text-muted-foreground">{left} of {it.qty} can come back</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button type="button" variant="outline" className="size-12" aria-label={`One less ${it.name} coming back`} onClick={() => set(q - 1)}><Minus className="size-5" /></Button>
                      <span className="w-8 text-center text-lg tabular-nums" aria-label={`${it.name} coming back`}>{q}</span>
                      <Button type="button" variant="outline" className="size-12" aria-label={`One more ${it.name} coming back`} onClick={() => set(q + 1)}><Plus className="size-5" /></Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Input aria-label="Reason for the exchange" value={retNote} onChange={(e) => setRetNote(e.target.value)} maxLength={200} placeholder="Reason (optional), e.g. size too small" className="h-12 text-base" />
            <p className="text-sm text-muted-foreground">Now scan or search the new items below.</p>
          </section>
        )}

        {/* Scan */}
        <form onSubmit={onScan} role="search" aria-label="Scan an item" className="space-y-2">
          <div className="flex gap-2">
            <Input
              ref={scanRef}
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              placeholder="Scan barcode (F2)"
              aria-label="Scan barcode"
              autoFocus
              autoComplete="off"
              autoCapitalize="characters"
              className="h-11 flex-1 text-base"
            />
            <Button type="submit" variant="outline" className="h-11 px-3" aria-label="Add scanned item">
              <ScanBarcode className="size-5" />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 px-3"
              aria-label="Scan with camera"
              onClick={() => setCameraOpen(true)}
            >
              <Camera className="size-5" />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 px-3"
              aria-label={soundOn ? "Turn the scan sound off" : "Turn the scan sound on"}
              aria-pressed={soundOn}
              onClick={() => {
                setSound(!soundOn);
                if (!soundOn) playScan("ok");
              }}
            >
              {soundOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5 text-muted-foreground" />}
            </Button>
          </div>
          {scanMiss && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
              <p className="flex-1">No item has the code <span className="font-mono">{scanMiss}</span>.</p>
              <Link href="/products/new" className="font-medium underline">Add product?</Link>
            </div>
          )}
        </form>

        {/* Search */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, size or colour"
              aria-label="Search items"
              className="h-10 pl-10 text-base"
            />
          </div>
          {results.length > 0 && (
            <ul className="divide-y rounded-xl border">
              {results.map((r) => (
                <li key={r.variantId}>
                  <button type="button" onClick={() => addVariant(r)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted">
                    {r.imageKey && r.productId && (
                      // eslint-disable-next-line @next/next/no-img-element -- private image from our own route
                      <img src={`/api/products/${r.productId}/photo?v=${encodeURIComponent(r.imageKey)}`} alt="" loading="lazy" className="size-10 shrink-0 rounded-md border object-cover" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{[r.productName, r.color, r.size].filter(Boolean).join(" · ")}</span>
                      <span className="block font-mono text-xs text-muted-foreground">{r.sku}</span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      {inr(Number(r.sellingPrice) * 100)}
                      <span className="block text-xs text-muted-foreground">{r.stockQty} pcs</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Cart */}
        <section aria-label="Items in this bill" className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Items</h2>
            <div className="flex flex-wrap justify-end gap-1">
              {!exchange && held.length > 0 && (
                <Button type="button" variant={showHeld ? "secondary" : "outline"} className="h-9" aria-expanded={showHeld} onClick={() => setShowHeld((v) => !v)}>
                  Held ({held.length})
                </Button>
              )}
              {!exchange && cart.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-9"
                  onClick={() => {
                    if (hold()) toast.success("Bill held on this device. Tap Held to bring it back.");
                  }}
                >
                  <Pause className="size-5" /> Hold
                </Button>
              )}
              <Button type="button" variant="ghost" className="h-9" onClick={addManual}>
                <Plus className="size-5" /> Custom item
              </Button>
            </div>
          </div>
          {showHeld && !exchange && held.length > 0 && (
            <ul aria-label="Held bills" className="divide-y rounded-xl border bg-amber-500/5">
              {held.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span className="min-w-0">
                    <span className="block font-medium">{b.summary}</span>
                    <span className="block text-sm text-muted-foreground">Held on this device · {heldWhen.format(new Date(b.heldAt))}</span>
                  </span>
                  <span className="flex gap-2">
                    <Button type="button" className="h-12 px-4 text-base" onClick={() => resume(b.id)}>Resume</Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="size-12"
                      aria-label={`Delete held bill ${b.summary}`}
                      onClick={async () => {
                        if (await confirm({ title: "Delete this held bill?", description: "It was not saved as a sale.", confirmLabel: "Delete", destructive: true })) dropHeld(b.id);
                      }}
                    >
                      <Trash2 className="size-5" />
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {cart.length === 0 ? (
            <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
              Scan an item, or search for one above.
            </p>
          ) : (
            <ul className="space-y-2">
              {cart.map((l, idx) => {
                const line = calc?.lines[idx];
                return (
                  <li key={l.key} className="space-y-2 rounded-xl border bg-card p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {l.variantId ? (
                          <p className="font-medium">{l.itemName}</p>
                        ) : (
                          <Input
                            aria-label="Custom item name"
                            value={l.itemName}
                            onChange={(e) => updateLine(l.key, { itemName: e.target.value })}
                            className="h-10 text-base"
                            placeholder="Hamper, bouquet, …"
                          />
                        )}
                        {l.sku && <p className="font-mono text-xs text-muted-foreground">{l.sku}</p>}
                      </div>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${l.itemName}`} onClick={() => removeLine(l.key)}>
                        <Trash2 className="size-5" />
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-end gap-2">
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="outline" className="size-10" aria-label="One less" onClick={() => updateLine(l.key, { qty: Math.max(1, l.qty - 1) })}>
                          <Minus className="size-5" />
                        </Button>
                        <span className="w-9 text-center text-lg font-semibold tabular-nums">{l.qty}</span>
                        <Button type="button" variant="outline" className="size-10" aria-label="One more" onClick={() => updateLine(l.key, { qty: l.qty + 1 })}>
                          <Plus className="size-5" />
                        </Button>
                      </div>
                      <LabeledInput label="Rate ₹" value={l.rate} onChange={(v) => updateLine(l.key, { rate: v })} inputMode="decimal" className="w-24" />
                      <div className="space-y-1">
                        <span className="text-xs text-muted-foreground">Discount</span>
                        <div className="flex items-center gap-2">
                          <Toggle2 value={l.discountType} onChange={(t) => updateLine(l.key, { discountType: t })} />
                          <Input
                            aria-label={`Discount for ${l.itemName}`}
                            value={l.discountValue}
                            onChange={(e) => updateLine(l.key, { discountValue: e.target.value })}
                            inputMode="decimal"
                            placeholder="0"
                            className="h-10 w-20 text-base"
                          />
                        </div>
                      </div>
                      <div className="ml-auto text-right">
                        <p className="text-xs text-muted-foreground">Line total</p>
                        <p className="text-lg font-semibold tabular-nums">{line ? inr(line.lineTotal) : "—"}</p>
                      </div>
                    </div>
                    {l.mrp && Number(l.mrp) > Number(l.rate || 0) && (
                      <p className="text-xs text-muted-foreground">MRP ₹{l.mrp}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

      {cart.length === 0 && !local && !exchange && quick.length > 0 && (
        <section aria-label="Quick add" className="space-y-2">
          <h3 className="text-sm font-semibold text-muted-foreground">Sold often. Tap to add</h3>
          {/* Phone: one row that scrolls sideways, so customer and payment stay close; wider: a grid */}
          <ul className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 xl:grid-cols-4 [scrollbar-width:none]">
            {quick.map((q) => (
              <li key={q.variantId} className="w-40 shrink-0 snap-start sm:w-auto">
                <button
                  type="button"
                  onClick={() => addVariant(q)}
                  className="flex h-full min-h-16 w-full flex-col items-start justify-between gap-1 rounded-xl border bg-card p-2.5 text-left hover:bg-muted"
                >
                  <span className="line-clamp-2 text-sm font-medium">{[q.productName, q.color, q.size].filter(Boolean).join(" · ")}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">{inr(Math.round(Number(q.sellingPrice) * 100))}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      </div>

      {/* Side panel: customer, bill discount, payment, totals */}
      <aside className="space-y-3 md:sticky md:top-4 md:self-start">
        {exchange ? (
          <section aria-label="Customer" className="space-y-1 rounded-xl border bg-card p-3">
            <h2 className="text-base font-semibold">Customer</h2>
            <p className="text-base">{exchange.customer ? `${exchange.customer.name ?? "No name"} · ${exchange.customer.phone}` : "Walk-in"}</p>
            <p className="text-sm text-muted-foreground">Same customer as {exchange.invoiceNo}.</p>
          </section>
        ) : (
        <section aria-label="Customer" className="space-y-2 rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Customer</h2>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4" checked={walkIn} onChange={(e) => {
                setWalkIn(e.target.checked);
                if (e.target.checked) {
                  setPhone("");
                  setCustomerName("");
                  setLookup(null);
                  latestPhone.current = "";
                }
              }} />
              Walk-in
            </label>
          </div>
          <Input
            ref={phoneRef}
            aria-label="Customer phone"
            value={phone}
            onChange={(e) => onPhoneChange(e.target.value)}
            placeholder="Phone (F4)"
            inputMode="tel"
            disabled={walkIn}
            className="h-10 text-base"
          />
          <Input
            aria-label="Customer name"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder={lookup?.found ? "Name" : "Name (for a new customer)"}
            disabled={walkIn}
            className="h-10 text-base"
          />
          {lookup?.found && (
            <p className="text-sm text-muted-foreground">
              {lookup.billCount} earlier bill{lookup.billCount === 1 ? "" : "s"} · spent {inr(Number(lookup.totalSpent) * 100)}
              {lookup.lastVisit && ` · last visit ${new Date(lookup.lastVisit).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}`}
            </p>
          )}
          {lookup && !lookup.found && <p className="text-sm text-muted-foreground">New customer. Add their name.</p>}
        </section>
        )}

        <section aria-label="Bill discount" className="flex items-center gap-2 rounded-xl border bg-card p-3">
          <h2 className="flex-1 text-base font-semibold">Bill discount</h2>
          <Toggle2 value={billDiscountType} onChange={(t) => t && setBillDiscountType(t)} />
          <Input
            aria-label="Bill discount value"
            value={billDiscountValue}
            onChange={(e) => setBillDiscountValue(e.target.value)}
            inputMode="decimal"
            placeholder="0"
            className="h-10 w-24 text-base"
          />
        </section>

        <section aria-label="Payment" className="space-y-2 rounded-xl border bg-card p-3">
          <h2 className="text-base font-semibold">{exchange ? (due >= 0 ? "Customer pays by" : "Give back by") : "Payment"}</h2>
          <div className={`grid gap-2 ${exchange ? "grid-cols-3" : "grid-cols-4"}`}>
            {(exchange ? (["cash", "upi", "card"] as const) : (["cash", "upi", "card", "mixed"] as const)).map((m) => (
              <Button
                key={m}
                type="button"
                variant={payment === m ? "default" : "outline"}
                aria-pressed={payment === m}
                className="h-10 px-1 text-sm uppercase"
                onClick={() => setPayment(m)}
              >
                {m === "mixed" ? "split" : m}
              </Button>
            ))}
          </div>
          {payment === "mixed" && (
            <SplitInputs value={split} onChange={setSplit} total={calc?.grandTotal ?? 0} />
          )}
          {payment === "cash" && (
            <CashChange key={clientId} due={exchange ? due : calc?.grandTotal ?? 0} />
          )}
        </section>

        <section aria-label="After saving" className="space-y-1 rounded-xl border bg-card px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-4">
          <h2 className="text-sm font-semibold">After saving</h2>
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={printOn}
              onChange={(e) => {
                setPrintOverride(e.target.checked);
                if (!noPhone) setAfterSave({ print: e.target.checked });
              }}
            />
            Print bill
          </label>
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={after.whatsapp} onChange={(e) => setAfterSave({ whatsapp: e.target.checked })} />
            Send bill on WhatsApp
          </label>
          </div>
          {after.whatsapp && !exchange && (walkIn || !normalisePhone(phone.trim())) && (
            <p className="text-xs text-muted-foreground">Goes only when the bill has the customer&apos;s phone.</p>
          )}
        </section>

        {/* Totals: desktop side panel. Phones use the bottom bar below. */}
        <section aria-label="Totals" className="hidden space-y-2 rounded-xl border bg-background p-3 shadow-sm md:block">
          {calc ? (
            <dl className="space-y-0.5 text-sm">
              <Row k="Subtotal" v={inr(calc.subtotal)} />
              {calc.billDiscountAmount > 0 && <Row k="Bill discount" v={`− ${inr(calc.billDiscountAmount)}`} />}
              {calc.roundOff !== 0 && <Row k="Round off" v={calc.roundOff > 0 ? `+ ${inr(calc.roundOff)}` : `− ${inr(-calc.roundOff)}`} />}
              {calc.saved > 0 && <Row k="You saved" v={inr(calc.saved)} accent />}
              {exchange && <Row k="New items total" v={inr(calc.grandTotal)} />}
              {exchange && <Row k="Exchange credit" v={`− ${inr(credit)}`} />}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">{totals.ok === false && totals.error ? totals.error : "Totals appear here."}</p>
          )}
          <div className="flex items-end justify-between border-t pt-2">
            <span className="text-base font-medium">{bigLabel}</span>
            <span className="text-2xl font-semibold tabular-nums">{bigValue}</span>
          </div>
          <Button type="button" className="h-12 w-full text-base" disabled={!canSave} onClick={save}>
            {saving ? "Saving…" : `${saveLabel} (F8)`}
          </Button>
        </section>
      </aside>

      {/* Phone: grand total and Save stay visible above the bottom tabs */}
      <div className="fixed inset-x-0 bottom-[4.5rem] z-30 flex items-center gap-3 border-t bg-background/95 p-3 backdrop-blur md:hidden">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{bigLabel}</p>
          <p className="text-2xl font-semibold tabular-nums">{bigValue}</p>
        </div>
        <Button type="button" className="h-14 px-5 text-base" disabled={!canSave} onClick={save}>
          {saving ? "Saving…" : saveLabel}
        </Button>
      </div>
      <div className="h-36 md:hidden" aria-hidden="true" />
    </div>
  );
}

/** Prints / stores the PDF after Save. Browser only (jspdf stays out of the Worker). */
const AfterSaveLazy = dynamic(() => import("./after-save").then((m) => m.AfterSave), { ssr: false });

/** Loaded only when the camera button is pressed, so the zxing code stays out of the first load. */
const CameraScanner = dynamic(() => import("./camera-scanner").then((m) => m.CameraScanner), {
  ssr: false,
  loading: () => <p className="p-4">Opening camera…</p>,
});

function Row({ k, v, accent }: { k: string; v: string; accent?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className={`tabular-nums ${accent ? "font-medium text-emerald-700 dark:text-emerald-400" : ""}`}>{v}</dd>
    </div>
  );
}

function Toggle2({ value, onChange }: { value: "amount" | "percent" | null; onChange: (t: "amount" | "percent") => void }) {
  return (
    <div role="group" aria-label="Discount type" className="inline-flex overflow-hidden rounded-lg border">
      {(["amount", "percent"] as const).map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={value === t}
          onClick={() => onChange(t)}
          className={`h-10 w-10 text-sm font-medium ${value === t ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
        >
          {t === "amount" ? "₹" : "%"}
        </button>
      ))}
    </div>
  );
}

function LabeledInput({
  label,
  value,
  onChange,
  inputMode,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  className?: string;
}) {
  return (
    <div className={`space-y-1 ${className ?? ""}`}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <Input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} inputMode={inputMode} className="h-10 text-base" />
    </div>
  );
}

/**
 * Cash counter help: type what the customer handed over, see the change to give back.
 * Only a calculator on screen; nothing here is saved with the bill.
 */
/** The bill just saved: number, total, what is being done with it, link to open it. */
function LastBillStrip({ bill, onClose }: { bill: LastBill; onClose: () => void }) {
  const notes = [
    bill.printed === "queued" && "printing",
    bill.printed === "here" && "printed",
    bill.printed === "failed" && "could not print",
    bill.whatsapp && (bill.offline ? "WhatsApp after sync" : "WhatsApp on the way"),
    bill.noPhoneForWhatsApp && "no phone, not sent on WhatsApp",
  ].filter(Boolean) as string[];
  return (
    <div role="status" aria-label="Last bill" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-600/30 bg-emerald-600/5 px-3 py-2">
      <p className="min-w-0 text-base">
        <span className="font-semibold">{bill.invoiceNo}</span> saved{bill.offline ? " on this laptop" : ""} · <span className="tabular-nums">{inr(bill.grandTotal)}</span>
        {notes.length > 0 && <span className="text-muted-foreground"> · {notes.join(" · ")}</span>}
        {bill.negativeStock.length > 0 && (
          <span className="block text-sm text-amber-700 dark:text-amber-400">
            Below zero in stock: {bill.negativeStock.map((n) => `${n.productName} (${n.stockQty})`).join(", ")}. Fix the stock count.
          </span>
        )}
      </p>
      <span className="flex items-center gap-1">
        {bill.invoiceId && (
          <Link href={`/bills/${bill.invoiceId}`} className="inline-flex h-10 items-center rounded-lg border px-3 text-sm hover:bg-muted">Open bill</Link>
        )}
        <Button type="button" variant="ghost" className="h-10 px-3 text-sm" onClick={onClose} aria-label="Hide last bill">Hide</Button>
      </span>
    </div>
  );
}

/** Amounts per mode for a split; shows what is left to collect. One empty mode can be filled with the rest. */
function SplitInputs({ value, onChange, total }: { value: Record<PayMode, string>; onChange: (v: Record<PayMode, string>) => void; total: number }) {
  const typed = PAY_MODES.map((m) => (value[m].trim() === "" ? 0 : parseRupeesToPaise(value[m])));
  const bad = typed.some((t) => t === null);
  const left = total - typed.reduce<number>((s, t) => s + (t ?? 0), 0);
  const empty = PAY_MODES.filter((m) => value[m].trim() === "");
  return (
    <div className="space-y-2 border-t pt-2" role="group" aria-label="Split amounts">
      <div className="grid grid-cols-3 gap-2">
        {PAY_MODES.map((m) => (
          <div key={m} className="space-y-1">
            <label htmlFor={`split-${m}`} className="text-sm font-medium">{payModeLabel(m)} ₹</label>
            <Input
              id={`split-${m}`}
              value={value[m]}
              onChange={(e) => onChange({ ...value, [m]: e.target.value })}
              inputMode="decimal"
              placeholder="0"
              className="h-10 text-base tabular-nums"
            />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" data-testid="split-left" className={`text-base font-medium ${bad || left < 0 ? "text-destructive" : left === 0 ? "text-emerald-700 dark:text-emerald-400" : ""}`}>
          {bad ? "Type amounts like 500 or 500.50" : left === 0 ? "Adds up to the bill" : left > 0 ? `${inr(left)} left to collect` : `${inr(-left)} more than the bill`}
        </p>
        {!bad && left > 0 && empty.length > 0 && empty.length < 3 && (
          <div className="flex flex-wrap gap-2">
            {empty.map((m) => (
              <Button key={m} type="button" variant="outline" className="h-10 text-sm" onClick={() => onChange({ ...value, [m]: (left / 100).toFixed(2).replace(/\.00$/, "") })}>
                Rest in {payModeLabel(m)}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CashChange({ due }: { due: number }) {
  const [given, setGiven] = useState("");
  if (due <= 0) return null;
  const paise = given.trim() ? parseRupeesToPaise(given) : null;
  const diff = paise === null ? null : paise - due;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2">
      <label htmlFor="cash-given" className="text-sm font-medium">Cash received (optional)</label>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          id="cash-given"
          value={given}
          onChange={(e) => setGiven(e.target.value)}
          inputMode="decimal"
          placeholder="e.g. 2000"
          className="h-10 w-28 text-base"
        />
        {diff !== null && (
          <p
            aria-live="polite"
            className={diff >= 0 ? "text-lg font-semibold text-emerald-700 dark:text-emerald-400" : "text-base font-medium text-destructive"}
          >
            {diff >= 0 ? `Give back ${inr(diff)}` : `Short by ${inr(-diff)}`}
          </p>
        )}
      </div>
      {given.trim() !== "" && paise === null && <p className="text-sm text-destructive">Type an amount, e.g. 2000</p>}
    </div>
  );
}
