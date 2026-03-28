import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Key, Webhook, Plus, Trash2, Copy, Check,
  Loader2, Eye, EyeOff, ChevronDown, ChevronUp,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";

// ── helpers ──────────────────────────────────────────────────────────────────

function apiHeaders() {
  const key = localStorage.getItem("api_key") ?? "";
  return { "x-api-key": key, "Content-Type": "application/json" };
}

async function apiFetch(path: string, init?: RequestInit) {
  const res = await fetch(`/api${path}`, { ...init, headers: { ...apiHeaders(), ...(init?.headers ?? {}) } });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Request failed");
  }
  return res.json();
}

// ── API Keys tab ──────────────────────────────────────────────────────────────

interface ApiKey {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button onClick={copy} className="text-muted-foreground hover:text-foreground transition-colors">
      {copied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

function NewKeyForm({ onCreated }: { onCreated: (raw: string) => void }) {
  const [name, setName] = useState("");
  const qc = useQueryClient();

  const { mutate, isPending } = useMutation({
    mutationFn: () => apiFetch("/keys", { method: "POST", body: JSON.stringify({ name }) }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["keys"] });
      setName("");
      onCreated(data.key);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="flex gap-2 mt-4">
      <input
        className="flex-1 rounded-md border bg-background px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
        placeholder="Key name (e.g. Production)"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && name && mutate()}
      />
      <Button size="sm" disabled={!name || isPending} onClick={() => mutate()}>
        {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        Create
      </Button>
    </div>
  );
}

function ApiKeysTab() {
  const qc = useQueryClient();
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);

  const { data, isLoading } = useQuery<{ data: ApiKey[] }>({
    queryKey: ["keys"],
    queryFn: () => apiFetch("/keys"),
  });

  const { mutate: revoke } = useMutation({
    mutationFn: (id: string) => apiFetch(`/keys/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["keys"] }); toast.success("Key revoked"); },
    onError: (err: Error) => toast.error(err.message),
  });

  const keys = data?.data ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        API keys authenticate requests. The raw key is only shown once at creation.
      </p>

      {newRawKey && (
        <div className="rounded-lg border border-green-500/30 bg-green-500/5 p-4 space-y-2">
          <p className="text-sm font-medium text-green-600">Key created — save it now, it won't be shown again.</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded bg-muted px-3 py-1.5 text-xs font-mono break-all">
              {showKey ? newRawKey : "•".repeat(Math.min(newRawKey.length, 48))}
            </code>
            <button onClick={() => setShowKey((v) => !v)} className="text-muted-foreground hover:text-foreground">
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            <CopyButton value={newRawKey} />
          </div>
          <Button variant="outline" size="sm" onClick={() => setNewRawKey(null)}>Dismiss</Button>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : keys.length === 0 ? (
        <div className="rounded-xl border py-10 text-center text-sm text-muted-foreground">No API keys yet.</div>
      ) : (
        <div className="rounded-xl border divide-y overflow-hidden">
          {keys.map((k) => (
            <div key={k.id} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/20">
              <Key className="h-4 w-4 text-muted-foreground shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{k.name}</p>
                <p className="text-xs text-muted-foreground">
                  Created {formatDate(k.createdAt)}
                  {k.lastUsedAt && ` · Last used ${formatDate(k.lastUsedAt)}`}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive hover:text-destructive shrink-0"
                onClick={() => revoke(k.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}

      <NewKeyForm onCreated={(raw) => { setNewRawKey(raw); setShowKey(false); }} />
    </div>
  );
}

// ── Webhooks tab ──────────────────────────────────────────────────────────────

const ALL_EVENTS = ["file.uploaded", "file.scanned", "file.processed", "file.deleted"];

interface WebhookEndpoint {
  id: string;
  url: string;
  events: string[];
  isActive: boolean;
  createdAt: string;
}

interface Delivery {
  id: string;
  eventType: string;
  status: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

function DeliveryBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    success: "bg-green-500/10 text-green-600",
    failed: "bg-red-500/10 text-red-600",
    pending: "bg-yellow-500/10 text-yellow-600",
  };
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${styles[status] ?? "bg-muted text-muted-foreground"}`}>
      {status}
    </span>
  );
}

function WebhookRow({ ep, onDelete }: { ep: WebhookEndpoint; onDelete: (id: string) => void }) {
  const [open, setOpen] = useState(false);

  const { data: deliveriesData, isLoading } = useQuery<{ data: Delivery[] }>({
    queryKey: ["webhook-deliveries", ep.id],
    queryFn: () => apiFetch(`/webhooks/${ep.id}/deliveries`),
    enabled: open,
  });

  return (
    <div className="border rounded-xl overflow-hidden">
      <div className="flex items-start gap-3 px-4 py-3">
        <Webhook className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium font-mono truncate">{ep.url}</p>
          <div className="flex flex-wrap gap-1 mt-1">
            {ep.events.length === 0
              ? <span className="text-xs text-muted-foreground">All events</span>
              : ep.events.map((e) => (
                <span key={e} className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono">{e}</span>
              ))}
          </div>
          <p className="text-xs text-muted-foreground mt-1">Created {formatDate(ep.createdAt)}</p>
        </div>
        <div className="flex gap-1 shrink-0">
          <Button variant="ghost" size="icon" onClick={() => setOpen((v) => !v)}>
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="text-destructive hover:text-destructive"
            onClick={() => onDelete(ep.id)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {open && (
        <div className="border-t bg-muted/20 px-4 py-3">
          <p className="text-xs font-medium text-muted-foreground mb-2">Recent deliveries</p>
          {isLoading ? (
            <div className="flex justify-center py-4"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>
          ) : (deliveriesData?.data ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">No deliveries yet.</p>
          ) : (
            <div className="space-y-1">
              {(deliveriesData?.data ?? []).map((d) => (
                <div key={d.id} className="flex items-center gap-3 text-xs">
                  <DeliveryBadge status={d.status} />
                  <span className="font-mono text-muted-foreground">{d.eventType}</span>
                  <span className="text-muted-foreground">{d.attempts} attempt{d.attempts !== 1 ? "s" : ""}</span>
                  {d.lastError && <span className="text-red-500 truncate max-w-[200px]">{d.lastError}</span>}
                  <span className="ml-auto text-muted-foreground whitespace-nowrap">{formatDate(d.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function NewWebhookForm({ onCreated }: { onCreated: () => void }) {
  const [url, setUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const qc = useQueryClient();

  const { mutate, isPending } = useMutation({
    mutationFn: () =>
      apiFetch("/webhooks", {
        method: "POST",
        body: JSON.stringify({ url, events: selectedEvents }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["webhooks"] });
      setUrl("");
      setSelectedEvents([]);
      toast.success("Webhook endpoint created");
      onCreated();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggle = (e: string) =>
    setSelectedEvents((prev) => (prev.includes(e) ? prev.filter((x) => x !== e) : [...prev, e]));

  return (
    <div className="rounded-xl border p-4 space-y-3 bg-muted/10">
      <p className="text-sm font-medium">Add endpoint</p>
      <input
        className="w-full rounded-md border bg-background px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
        placeholder="https://example.com/webhook"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      <div>
        <p className="text-xs text-muted-foreground mb-1.5">Events (leave empty for all)</p>
        <div className="flex flex-wrap gap-2">
          {ALL_EVENTS.map((e) => (
            <button
              key={e}
              onClick={() => toggle(e)}
              className={`rounded-full px-3 py-1 text-xs font-mono border transition-colors ${
                selectedEvents.includes(e)
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background border-border hover:bg-muted"
              }`}
            >
              {e}
            </button>
          ))}
        </div>
      </div>
      <Button size="sm" disabled={!url || isPending} onClick={() => mutate()}>
        {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        Add endpoint
      </Button>
    </div>
  );
}

function WebhooksTab() {
  const [showForm, setShowForm] = useState(false);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery<{ data: WebhookEndpoint[] }>({
    queryKey: ["webhooks"],
    queryFn: () => apiFetch("/webhooks"),
  });

  const { mutate: deleteEp } = useMutation({
    mutationFn: (id: string) => apiFetch(`/webhooks/${id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["webhooks"] }); toast.success("Endpoint deleted"); },
    onError: (err: Error) => toast.error(err.message),
  });

  const endpoints = data?.data ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Receive HTTP POST notifications when events occur. Payloads are HMAC-signed.
      </p>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="space-y-3">
          {endpoints.map((ep) => (
            <WebhookRow key={ep.id} ep={ep} onDelete={deleteEp} />
          ))}
          {endpoints.length === 0 && !showForm && (
            <div className="rounded-xl border py-10 text-center text-sm text-muted-foreground">
              No webhook endpoints configured.
            </div>
          )}
        </div>
      )}

      {showForm ? (
        <NewWebhookForm onCreated={() => setShowForm(false)} />
      ) : (
        <Button variant="outline" size="sm" onClick={() => setShowForm(true)}>
          <Plus className="h-4 w-4" />
          Add endpoint
        </Button>
      )}
    </div>
  );
}

// ── Settings page ─────────────────────────────────────────────────────────────

type Tab = "keys" | "webhooks";

export function SettingsPage() {
  const [tab, setTab] = useState<Tab>("keys");

  return (
    <AppShell>
      <div className="space-y-6 max-w-3xl mx-auto">
        <div>
          <h1 className="text-xl font-semibold">Settings</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Manage API keys and webhook endpoints.</p>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b">
          {(["keys", "webhooks"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${
                tab === t
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {t === "keys" ? <Key className="h-4 w-4" /> : <Webhook className="h-4 w-4" />}
              {t === "keys" ? "API Keys" : "Webhooks"}
            </button>
          ))}
        </div>

        <div>{tab === "keys" ? <ApiKeysTab /> : <WebhooksTab />}</div>
      </div>
    </AppShell>
  );
}
