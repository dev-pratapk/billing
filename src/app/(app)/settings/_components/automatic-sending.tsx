"use client";

import { useConfirm } from "@/components/confirm";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { Copy, Laptop, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { PrintingSetup } from "./desktop-printers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { desktopSender, type DesktopSenderStatus } from "@/lib/desktop";
import { createAgentLogin, retryFailedJob, sendingStatus, turnOffAgent, type AgentView, type SendingStatus } from "../agent-actions";

const AgentQr = dynamic(() => import("./agent-qr").then((m) => m.AgentQr), {
  ssr: false,
  loading: () => <div className="size-[260px] animate-pulse rounded-lg border bg-muted" />,
});

const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

const KINDS = {
  whatsapp: {
    title: "WhatsApp sender",
    icon: MessageCircle,
    defaultName: "WhatsApp sender",
    what: "Sends each bill's message with its link to the customer on WhatsApp from the shop number, right after Save. Runs in the desktop app on the counter laptop, or on a server.",
  },
} as const;

const noSubscribe = () => () => {};

/** Settings → Automatic sending. Refreshes every few seconds so the QR and status stay current. */
export function AutomaticSending({ initial }: { initial: SendingStatus }) {
  const [status, setStatus] = useState(initial);
  const [pending, start] = useTransition();
  const [newToken, setNewToken] = useState<{ kind: AgentView["kind"]; token: string } | null>(null);
  // In the desktop app the sender can run on this laptop (ADR 0024); null in a browser
  const desk = useSyncExternalStore(noSubscribe, desktopSender, () => null);
  const [laptop, setLaptop] = useState<DesktopSenderStatus | null>(null);

  useEffect(() => {
    if (!desk) return;
    let live = true;
    const read = () => void desk.senderStatus().then((s) => live && setLaptop(s), () => undefined);
    read();
    const t = setInterval(read, 3000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [desk]);

  useEffect(() => {
    let live = true;
    const t = setInterval(async () => {
      try {
        const s = await sendingStatus();
        if (live) setStatus(s);
      } catch {
        /* offline for a moment: keep the last status */
      }
    }, 4000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);

  const refresh = async () => setStatus(await sendingStatus());

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {(["whatsapp"] as const).map((kind) => (
          <AgentCard
            key={kind}
            kind={kind}
            agents={status.agents.filter((a) => a.kind === kind)}
            waiting={status.pending[kind]}
            token={newToken?.kind === kind ? newToken.token : null}
            busy={pending}
            onLaptop={desk !== null}
            laptop={laptop}
            onCreate={(name, where) =>
              start(async () => {
                const r = await createAgentLogin({ kind, name });
                if (!r.ok) return void toast.error(r.error);
                if (where === "laptop" && desk) {
                  // The key goes straight to the desktop app; nobody has to copy it
                  const err = await desk.startSender(r.token);
                  if (err) toast.error(err);
                  else toast.success("The sender runs on this laptop. Scan the QR when it shows.");
                  setLaptop(await desk.senderStatus());
                } else {
                  setNewToken({ kind, token: r.token });
                }
                await refresh();
              })
            }
            onTurnOff={(id) =>
              start(async () => {
                // If this laptop runs it, stop it here too and forget the WhatsApp link
                if (desk && (await desk.senderStatus())?.configured) {
                  await desk.stopSender();
                  setLaptop(await desk.senderStatus());
                }
                await turnOffAgent(id);
                setNewToken(null);
                await refresh();
              })
            }
          />
        ))}
        <PrintingSetup />
      </div>

      {status.failed.length > 0 && (
        <section aria-label="Not sent" className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <h3 className="text-base font-semibold">Could not send or print</h3>
          <ul className="divide-y">
            {status.failed.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 text-sm">
                  <Link href={`/bills/${f.invoiceId}`} className="font-medium underline">{f.invoiceNo}</Link> · WhatsApp ·{" "}
                  {f.lastError ?? "failed"}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      await retryFailedJob(f.id);
                      await refresh();
                    })
                  }
                >
                  Try again
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function AgentCard({
  kind,
  agents,
  waiting,
  token,
  busy,
  onLaptop,
  laptop,
  onCreate,
  onTurnOff,
}: {
  kind: keyof typeof KINDS;
  agents: AgentView[];
  waiting: number;
  token: string | null;
  busy: boolean;
  /** Shown inside the desktop app, which can run the sender itself. */
  onLaptop: boolean;
  laptop: DesktopSenderStatus | null;
  onCreate: (name: string, where: "laptop" | "server") => void;
  onTurnOff: (id: string) => void;
}) {
  const confirm = useConfirm();
  const k = KINDS[kind];
  const Icon = k.icon;
  const [name, setName] = useState<string>(onLaptop ? "Counter laptop" : k.defaultName);
  const agent = agents[0] ?? null;
  const runsHere = Boolean(agent && laptop?.running && laptop.name === agent.name);

  return (
    <section aria-label={k.title} className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 size-6 shrink-0 text-primary" />
        <div className="min-w-0">
          <h3 className="text-base font-semibold">{k.title}</h3>
          <p className="text-sm text-muted-foreground">{k.what}</p>
        </div>
      </div>

      {agent ? (
        <div className="space-y-3">
          <p className="text-base" data-testid={`${kind}-agent-status`}>
            <span className={`mr-2 inline-block size-2.5 rounded-full ${agent.online ? (agent.state === "ready" ? "bg-emerald-600" : "bg-amber-500") : "bg-muted-foreground"}`} aria-hidden="true" />
            <span className="font-medium">{agent.name}</span> · {statusText(agent)}
          </p>
          {agent.detail && <p className="text-sm text-muted-foreground">{agent.detail}</p>}
          {runsHere && (
            <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm">
              <Laptop className="mt-0.5 size-4 shrink-0" />
              Runs on this laptop. Keep the app open: bills saved while it is closed go out when it is opened again.
            </p>
          )}
          {agent.online && agent.state === "needs_qr" && agent.qr && (
            <div className="space-y-2">
              <p className="text-sm">On the shop phone: WhatsApp → Settings → Linked devices → Link a device, then scan this.</p>
              <AgentQr text={agent.qr} />
            </div>
          )}
          {waiting > 0 && (
            <p className="text-sm">
              {waiting} bill{waiting === 1 ? "" : "s"} waiting{!agent.online ? " (the sender is off)" : ""}.
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="h-10"
            disabled={busy}
            onClick={async () => {
              if (await confirm({ title: `Turn off "${agent.name}"?`, description: "Its login stops working. You can set up a new one.", confirmLabel: "Turn off", destructive: true })) onTurnOff(agent.id);
            }}
          >
            Turn off
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onCreate(name, onLaptop ? "laptop" : "server");
          }}
        >
          <label className="min-w-0 flex-1 space-y-1 text-sm">
            <span className="font-medium">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="h-12 text-base" aria-label={`${k.title} name`} />
          </label>
          {onLaptop ? (
            <>
              <Button type="submit" className="h-12 text-base" disabled={busy}>
                <Laptop />
                Set up on this laptop
              </Button>
              <Button type="button" variant="ghost" className="h-12 text-base" disabled={busy} onClick={() => onCreate(name, "server")}>
                For a server instead
              </Button>
            </>
          ) : (
            <Button type="submit" className="h-12 text-base" disabled={busy}>Set up</Button>
          )}
        </form>
      )}

      {token && (
        <div role="status" className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
          <p className="text-sm font-medium">Login key for the server. Copy it now: it is shown only once.</p>
          <div className="flex gap-2">
            <Input readOnly value={token} aria-label="Agent login key" className="h-12 font-mono text-sm" onFocus={(e) => e.target.select()} />
            <Button
              type="button"
              variant="outline"
              className="h-12"
              aria-label="Copy login key"
              onClick={() => navigator.clipboard?.writeText(token).then(() => toast.success("Copied"), () => toast.error("Select it and copy"))}
            >
              <Copy className="size-5" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Put it in the agent&apos;s settings file (see agent/README.md): VGR_URL = this app&apos;s address, VGR_AGENT_KEY = this key.
          </p>
        </div>
      )}
    </section>
  );
}

function statusText(a: AgentView): string {
  if (!a.online) return a.lastSeenAt ? `off · last seen ${when.format(new Date(a.lastSeenAt))}` : "not started yet";
  switch (a.state) {
    case "ready":
      return a.kind === "whatsapp" ? "connected" : "ready to print";
    case "needs_qr":
      return "waiting to be linked";
    case "logged_out":
      return "WhatsApp logged out: restart the sender to get a new QR";
    case "error":
      return "has a problem";
    default:
      return "starting";
  }
}
