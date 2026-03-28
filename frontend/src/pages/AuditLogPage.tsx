import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Shield, Upload, Trash2, Eye, Share2, AlertTriangle,
  CheckCircle, XCircle, ChevronLeft, ChevronRight, Loader2,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";

const EVENT_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  "file.uploaded":        { label: "Uploaded",       icon: <Upload className="h-3.5 w-3.5" />,       color: "text-blue-500" },
  "file.upload.started":  { label: "Upload started",  icon: <Upload className="h-3.5 w-3.5" />,       color: "text-blue-400" },
  "file.scanned":         { label: "Scanned (clean)", icon: <CheckCircle className="h-3.5 w-3.5" />,  color: "text-green-500" },
  "file.infected":        { label: "Infected",        icon: <XCircle className="h-3.5 w-3.5" />,      color: "text-red-500" },
  "file.processed":       { label: "Processed",       icon: <CheckCircle className="h-3.5 w-3.5" />,  color: "text-green-400" },
  "file.deleted":         { label: "Deleted",         icon: <Trash2 className="h-3.5 w-3.5" />,       color: "text-red-400" },
  "file.accessed":        { label: "Accessed",        icon: <Eye className="h-3.5 w-3.5" />,          color: "text-muted-foreground" },
  "file.deduplicated":    { label: "Deduplicated",    icon: <Shield className="h-3.5 w-3.5" />,       color: "text-purple-500" },
  "share.created":        { label: "Share created",   icon: <Share2 className="h-3.5 w-3.5" />,       color: "text-yellow-500" },
  "share.accessed":       { label: "Share accessed",  icon: <Share2 className="h-3.5 w-3.5" />,       color: "text-yellow-400" },
  "quota.exceeded":       { label: "Quota exceeded",  icon: <AlertTriangle className="h-3.5 w-3.5" />, color: "text-orange-500" },
  "scan.unavailable":     { label: "Scan unavailable",icon: <AlertTriangle className="h-3.5 w-3.5" />, color: "text-orange-400" },
};

function EventBadge({ type }: { type: string }) {
  const meta = EVENT_META[type] ?? { label: type, icon: <Shield className="h-3.5 w-3.5" />, color: "text-muted-foreground" };
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${meta.color}`}>
      {meta.icon}
      {meta.label}
    </span>
  );
}

interface AuditRow {
  id: string;
  eventType: string;
  actor: string;
  fileId: string | null;
  ipAddress: string | null;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

function useAuditLogs(page: number) {
  return useQuery<{ data: AuditRow[]; page: number; limit: number }>({
    queryKey: ["audit", page],
    queryFn: async () => {
      const key = localStorage.getItem("api_key") ?? "";
      const res = await fetch(`/api/audit?page=${page}&limit=50`, {
        headers: { "x-api-key": key },
      });
      if (!res.ok) throw new Error("Failed to load audit log");
      return res.json();
    },
    placeholderData: (prev) => prev,
  });
}

export function AuditLogPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useAuditLogs(page);
  const rows = data?.data ?? [];
  const hasMore = rows.length === 50;

  return (
    <AppShell>
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold">Audit Log</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Immutable record of all activity on your account.
          </p>
        </div>

        <div className="rounded-xl border overflow-hidden">
          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-2">
              <Shield className="h-8 w-8" />
              <p className="text-sm">No events yet.</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Event</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Actor</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">File ID</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">IP</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-3">
                      <EventBadge type={row.eventType} />
                      {row.payload && Object.keys(row.payload).length > 0 && (
                        <p className="text-xs text-muted-foreground mt-0.5 font-mono truncate max-w-[220px]">
                          {JSON.stringify(row.payload)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground font-mono text-xs truncate max-w-[140px]">
                      {row.actor}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground font-mono text-xs">
                      {row.fileId ? (
                        <a
                          href={`/files/${row.fileId}`}
                          className="hover:underline hover:text-foreground transition-colors"
                        >
                          {row.fileId.slice(0, 8)}…
                        </a>
                      ) : (
                        <span className="text-muted-foreground/40">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">
                      {row.ipAddress ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground text-xs whitespace-nowrap">
                      {formatDate(row.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Page {page}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-4 w-4" />
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={!hasMore} onClick={() => setPage((p) => p + 1)}>
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
