import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft, Download, Share2, Trash2, Clock, HardDrive,
  FileType, Hash, Eye, ShieldCheck, ShieldAlert, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { FileStatusBadge } from "@/components/files/FileStatusBadge";
import { ShareModal } from "@/components/modals/ShareModal";
import { DeleteConfirmDialog } from "@/components/modals/DeleteConfirmDialog";
import { Button } from "@/components/ui/button";
import { useFile } from "@/hooks/useFile";
import { useDeleteFile } from "@/hooks/useDeleteFile";
import { formatBytes, formatDate } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";

function VideoPlayer({ url, filename }: { url: string; filename: string }) {
  return (
    <video
      controls
      className="w-full max-h-[480px] rounded-lg bg-black"
      src={url}
      title={filename}
    >
      Your browser does not support video playback.
    </video>
  );
}

function ImagePreview({ url, filename }: { url: string; filename: string }) {
  return (
    <img
      src={url}
      alt={filename}
      className="max-h-[480px] w-full rounded-lg object-contain bg-muted"
    />
  );
}

function PdfPreview({ url }: { url: string }) {
  return (
    <iframe
      src={url}
      className="w-full h-[600px] rounded-lg border"
      title="PDF preview"
    />
  );
}

function MetaRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-3 border-b last:border-0">
      <div className="mt-0.5 text-muted-foreground shrink-0">{icon}</div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-sm font-medium break-all">{value}</p>
      </div>
    </div>
  );
}

export function FileDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: file, isLoading } = useFile(id ?? null);
  const { mutate: deleteFile } = useDeleteFile();
  const [shareOpen, setShareOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  // Fetch a fresh presigned URL (don't cache — they expire)
  useEffect(() => {
    if (!file || file.status !== "ready") return;
    const key = localStorage.getItem("api_key") ?? "";
    fetch(`/api/files/${file.id}`, { headers: { "x-api-key": key } })
      .then((r) => r.json())
      .then((d) => setDownloadUrl(d.downloadUrl ?? null))
      .catch(() => {});
  }, [file]);

  const handleDownload = () => {
    if (downloadUrl) window.open(downloadUrl, "_blank");
    else toast.error("Download URL not available yet");
  };

  const handleDelete = () => {
    if (!file) return;
    deleteFile(file.id, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["files"] });
        navigate("/");
      },
    });
  };

  if (isLoading) {
    return (
      <AppShell>
        <div className="flex items-center justify-center py-32">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </AppShell>
    );
  }

  if (!file) {
    return (
      <AppShell>
        <div className="flex flex-col items-center justify-center py-32 gap-3 text-muted-foreground">
          <p>File not found.</p>
          <Button variant="outline" onClick={() => navigate("/")}>Back to Dashboard</Button>
        </div>
      </AppShell>
    );
  }

  const isImage = file.contentType.startsWith("image/");
  const isVideo = file.contentType.startsWith("video/");
  const isPdf = file.contentType === "application/pdf";
  const isReady = file.status === "ready";
  const meta = (file as any).metadata;

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Breadcrumb */}
        <button
          onClick={() => navigate("/")}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </button>

        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-semibold break-all">{file.originalName}</h1>
            <div className="flex items-center gap-2 mt-1">
              <FileStatusBadge status={file.status} />
              <span className="text-xs text-muted-foreground">{file.contentType}</span>
              <span className="text-xs text-muted-foreground">•</span>
              <span className="text-xs text-muted-foreground">{formatBytes(file.sizeBytes)}</span>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={handleDownload} disabled={!isReady}>
              <Download className="h-4 w-4" />
              Download
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShareOpen(true)} disabled={!isReady}>
              <Share2 className="h-4 w-4" />
              Share
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
          </div>
        </div>

        {/* Preview */}
        {isReady && downloadUrl && (
          <div className="rounded-xl border bg-card overflow-hidden">
            {isVideo && <VideoPlayer url={downloadUrl} filename={file.originalName} />}
            {isImage && <ImagePreview url={downloadUrl} filename={file.originalName} />}
            {isPdf && <PdfPreview url={downloadUrl} />}
            {!isVideo && !isImage && !isPdf && (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
                <div className="text-5xl">📄</div>
                <p className="text-sm">No preview available for this file type.</p>
                <Button size="sm" onClick={handleDownload}>Download to view</Button>
              </div>
            )}
          </div>
        )}

        {/* Not ready yet */}
        {!isReady && (
          <div className="rounded-xl border bg-muted/30 flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
            {file.status === "pending" ? (
              <>
                <Loader2 className="h-8 w-8 animate-spin" />
                <p className="text-sm">File is being scanned and processed…</p>
              </>
            ) : file.status === "infected" ? (
              <>
                <ShieldAlert className="h-8 w-8 text-destructive" />
                <p className="text-sm font-medium text-destructive">Malware detected — file has been removed</p>
              </>
            ) : (
              <>
                <ShieldCheck className="h-8 w-8" />
                <p className="text-sm">Processing failed</p>
              </>
            )}
          </div>
        )}

        {/* Two-column: details + metadata */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* File info */}
          <div className="rounded-xl border bg-card p-4">
            <h2 className="text-sm font-semibold mb-1">File Details</h2>
            <MetaRow icon={<HardDrive className="h-4 w-4" />} label="Size" value={formatBytes(file.sizeBytes)} />
            <MetaRow icon={<FileType className="h-4 w-4" />} label="Type" value={file.contentType} />
            <MetaRow icon={<Eye className="h-4 w-4" />} label="Visibility" value={file.visibility} />
            <MetaRow icon={<Clock className="h-4 w-4" />} label="Uploaded" value={formatDate(file.createdAt)} />
            <MetaRow
              icon={<Hash className="h-4 w-4" />}
              label="SHA-256"
              value={<span className="font-mono text-xs">{(file as any).sha256Hash}</span>}
            />
          </div>

          {/* Processing metadata */}
          <div className="rounded-xl border bg-card p-4">
            <h2 className="text-sm font-semibold mb-1">Processing Metadata</h2>
            {meta ? (
              <>
                {meta.dimensions && (
                  <MetaRow
                    icon={<FileType className="h-4 w-4" />}
                    label="Dimensions"
                    value={`${meta.dimensions.width} × ${meta.dimensions.height}px`}
                  />
                )}
                {meta.durationMs && (
                  <MetaRow
                    icon={<Clock className="h-4 w-4" />}
                    label="Duration"
                    value={`${(meta.durationMs / 1000).toFixed(1)}s`}
                  />
                )}
                {meta.thumbnails && (
                  <div className="py-3 border-b last:border-0">
                    <p className="text-xs text-muted-foreground mb-2">Thumbnails</p>
                    <div className="flex gap-2">
                      {Object.entries(meta.thumbnails as Record<string, string>).map(([size]) => (
                        <span key={size} className="rounded bg-muted px-2 py-1 text-xs font-mono">{size}</span>
                      ))}
                    </div>
                  </div>
                )}
                {meta.exif && Object.keys(meta.exif).length > 0 && (
                  <div className="py-3">
                    <p className="text-xs text-muted-foreground mb-2">EXIF Data</p>
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {Object.entries(meta.exif as Record<string, unknown>)
                        .slice(0, 12)
                        .map(([k, v]) => (
                          <div key={k} className="flex justify-between text-xs gap-2">
                            <span className="text-muted-foreground truncate">{k}</span>
                            <span className="font-mono truncate max-w-[140px]">{String(v)}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
                {!meta.dimensions && !meta.thumbnails && (!meta.exif || Object.keys(meta.exif as object).length === 0) && (
                  <p className="text-sm text-muted-foreground py-4 text-center">No metadata extracted</p>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground py-4 text-center">
                {file.status === "pending" ? "Processing…" : "No metadata available"}
              </p>
            )}
          </div>
        </div>
      </div>

      <ShareModal fileId={file.id} open={shareOpen} onOpenChange={setShareOpen} />
      <DeleteConfirmDialog
        open={deleteOpen}
        filename={file.originalName}
        onConfirm={handleDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </AppShell>
  );
}
