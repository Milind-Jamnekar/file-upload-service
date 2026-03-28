import { Badge } from "@/components/ui/badge";

type Status = "pending" | "ready" | "infected" | "failed";

const config: Record<Status, { label: string; variant: "warning" | "success" | "destructive" | "outline" }> = {
  pending:  { label: "Processing", variant: "warning" },
  ready:    { label: "Ready",      variant: "success" },
  infected: { label: "Infected",   variant: "destructive" },
  failed:   { label: "Failed",     variant: "destructive" },
};

export function FileStatusBadge({ status }: { status: string }) {
  const cfg = config[status as Status] ?? { label: status, variant: "outline" as const };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
