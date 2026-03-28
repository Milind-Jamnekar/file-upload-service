import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, Share2, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { FileStatusBadge } from "./FileStatusBadge";
import { Button } from "@/components/ui/button";
import { ShareModal } from "@/components/modals/ShareModal";
import { DeleteConfirmDialog } from "@/components/modals/DeleteConfirmDialog";
import { useDeleteFile } from "@/hooks/useDeleteFile";
import { formatBytes, formatDate, getFileIcon } from "@/lib/utils";

interface FileRecord {
  id: string;
  originalName: string;
  sizeBytes: number;
  contentType: string;
  status: string;
  visibility: string;
  createdAt: string | Date;
}

interface FileTableProps {
  files: FileRecord[];
  isLoading: boolean;
  page: number;
  onPageChange: (page: number) => void;
  hasMore: boolean;
}

export function FileTable({ files, isLoading, page, onPageChange, hasMore }: FileTableProps) {
  const navigate = useNavigate();
  const [shareFileId, setShareFileId] = useState<string | null>(null);
  const [deleteFileId, setDeleteFileId] = useState<string | null>(null);
  const [deleteFileName, setDeleteFileName] = useState("");
  const { mutate: deleteFile, isPending: isDeleting } = useDeleteFile();

  const handleDownload = async (id: string) => {
    const key = localStorage.getItem("api_key") ?? "";
    const res = await fetch(`/api/files/${id}`, { headers: { "x-api-key": key } });
    if (!res.ok) { toast.error("Could not get download link"); return; }
    const file = await res.json();
    if (file.downloadUrl) {
      window.open(file.downloadUrl, "_blank");
    } else {
      toast.error("File not available for download yet");
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (files.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
        <div className="text-5xl">📂</div>
        <p className="text-sm">No files yet. Drop some files above to get started.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="rounded-md border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">Name</th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">Size</th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">Type</th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">Uploaded</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {files.map((file) => (
              <tr key={file.id} className="hover:bg-muted/30 transition-colors">
                <td className="px-4 py-3">
                  <div
                    className="flex items-center gap-2 cursor-pointer"
                    onClick={() => navigate(`/files/${file.id}`)}
                  >
                    <span className="text-base">{getFileIcon(file.contentType)}</span>
                    <span className="font-medium truncate max-w-[200px] hover:underline" title={file.originalName}>
                      {file.originalName}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{formatBytes(file.sizeBytes)}</td>
                <td className="px-4 py-3 text-muted-foreground text-xs">{file.contentType}</td>
                <td className="px-4 py-3"><FileStatusBadge status={file.status} /></td>
                <td className="px-4 py-3 text-muted-foreground text-xs">{formatDate(file.createdAt)}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1 justify-end">
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Download"
                      disabled={file.status !== "ready"}
                      onClick={() => handleDownload(file.id)}
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Share"
                      disabled={file.status !== "ready"}
                      onClick={() => setShareFileId(file.id)}
                    >
                      <Share2 className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Delete"
                      className="text-destructive hover:text-destructive"
                      disabled={isDeleting}
                      onClick={() => {
                        setDeleteFileId(file.id);
                        setDeleteFileName(file.originalName);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between mt-4">
        <p className="text-sm text-muted-foreground">Page {page}</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page === 1} onClick={() => onPageChange(page - 1)}>
            Previous
          </Button>
          <Button variant="outline" size="sm" disabled={!hasMore} onClick={() => onPageChange(page + 1)}>
            Next
          </Button>
        </div>
      </div>

      <ShareModal
        fileId={shareFileId}
        open={!!shareFileId}
        onOpenChange={(open) => { if (!open) setShareFileId(null); }}
      />
      <DeleteConfirmDialog
        open={!!deleteFileId}
        filename={deleteFileName}
        onConfirm={() => {
          if (deleteFileId) deleteFile(deleteFileId);
          setDeleteFileId(null);
        }}
        onCancel={() => setDeleteFileId(null)}
      />
    </div>
  );
}
