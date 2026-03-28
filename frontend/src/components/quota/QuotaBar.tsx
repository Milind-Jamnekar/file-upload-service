import { Progress } from "@/components/ui/progress";
import { useQuota } from "@/hooks/useQuota";
import { formatBytes, cn } from "@/lib/utils";

function colorForPct(pct: number) {
  if (pct >= 90) return "bg-red-500";
  if (pct >= 75) return "bg-yellow-500";
  return "bg-primary";
}

export function QuotaBar() {
  const { data, isLoading } = useQuota();

  if (isLoading || !data) {
    return <div className="h-14 animate-pulse rounded-md bg-muted" />;
  }

  const bytesPct = data.bytesLimit > 0 ? (data.bytesUsed / data.bytesLimit) * 100 : 0;
  const filesPct = data.filesLimit > 0 ? (data.filesUsed / data.filesLimit) * 100 : 0;

  return (
    <div className="rounded-lg border bg-card p-4 space-y-3">
      <h3 className="text-sm font-medium">Storage Quota</h3>

      <div className="space-y-1">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Storage</span>
          <span>{formatBytes(data.bytesUsed)} / {formatBytes(data.bytesLimit)}</span>
        </div>
        <Progress value={bytesPct} indicatorClassName={cn(colorForPct(bytesPct))} />
      </div>

      <div className="space-y-1">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Files</span>
          <span>{data.filesUsed.toLocaleString()} / {data.filesLimit.toLocaleString()}</span>
        </div>
        <Progress value={filesPct} indicatorClassName={cn(colorForPct(filesPct))} />
      </div>
    </div>
  );
}
