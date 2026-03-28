import { X, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import type { UploadState } from "@/hooks/useUpload";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function UploadItem({ upload }: { upload: UploadState }) {
  const isProcessing = upload.status === "processing";
  const isDone = upload.status === "done";
  const isError = upload.status === "error";

  return (
    <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm">
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="font-medium truncate">{upload.filename}</span>
          <span
            className={cn(
              "text-xs shrink-0",
              isDone && "text-green-600",
              isError && "text-destructive",
              !isDone && !isError && "text-muted-foreground"
            )}
          >
            {isDone ? "Done" : isError ? (upload.error ?? "Error") : isProcessing ? "Processing…" : `${upload.progress}%`}
          </span>
        </div>
        <Progress
          value={isDone ? 100 : upload.progress}
          indicatorClassName={cn(
            isDone && "bg-green-500",
            isError && "bg-destructive",
            isProcessing && "bg-yellow-400 animate-pulse"
          )}
        />
      </div>

      <div className="shrink-0">
        {isDone && <CheckCircle2 className="h-4 w-4 text-green-500" />}
        {isError && <AlertCircle className="h-4 w-4 text-destructive" />}
        {isProcessing && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        {upload.status === "uploading" && (
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={upload.abort}>
            <X className="h-3 w-3" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function UploadQueue({ uploads }: { uploads: UploadState[] }) {
  if (uploads.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        Uploads ({uploads.length})
      </p>
      {uploads.map((u) => (
        <UploadItem key={u.id} upload={u} />
      ))}
    </div>
  );
}
