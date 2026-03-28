import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { Upload, CloudUpload } from "lucide-react";
import { cn } from "@/lib/utils";

const ACCEPTED_TYPES = {
  "image/jpeg": [],
  "image/png": [],
  "image/webp": [],
  "image/gif": [],
  "video/mp4": [],
  "application/pdf": [],
  "text/plain": [],
};

interface DropZoneProps {
  onFiles: (files: File[]) => void;
}

export function DropZone({ onFiles }: DropZoneProps) {
  const onDrop = useCallback(
    (accepted: File[]) => {
      if (accepted.length > 0) onFiles(accepted);
    },
    [onFiles]
  );

  const { getRootProps, getInputProps, isDragActive, isDragReject } = useDropzone({
    onDrop,
    accept: ACCEPTED_TYPES,
    maxSize: 100 * 1024 * 1024, // 100 MB
    multiple: true,
  });

  return (
    <div
      {...getRootProps()}
      className={cn(
        "relative flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-10 transition-colors cursor-pointer select-none",
        isDragActive && !isDragReject && "border-primary bg-primary/5",
        isDragReject && "border-destructive bg-destructive/5",
        !isDragActive && "border-muted-foreground/30 hover:border-primary/50 hover:bg-muted/30"
      )}
    >
      <input {...getInputProps()} />

      {isDragActive ? (
        <CloudUpload className="h-10 w-10 text-primary animate-bounce" />
      ) : (
        <Upload className="h-10 w-10 text-muted-foreground" />
      )}

      <div className="text-center">
        <p className="font-medium text-sm">
          {isDragReject
            ? "File type not supported"
            : isDragActive
            ? "Drop to upload"
            : "Drop files here or click to browse"}
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          Images, PDF, MP4, TXT — up to 100 MB each
        </p>
        <p className="text-xs text-muted-foreground">
          Files ≥ 5 MB use resumable chunked upload automatically
        </p>
      </div>
    </div>
  );
}
