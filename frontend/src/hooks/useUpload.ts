import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

export type UploadStatus = "uploading" | "processing" | "done" | "error";

export interface UploadState {
  id: string;
  filename: string;
  progress: number;
  status: UploadStatus;
  error?: string;
  abort: () => void;
}

const CHUNK_THRESHOLD = 5 * 1024 * 1024; // 5 MB — use chunked above this
const CHUNK_SIZE = 5 * 1024 * 1024;

export function useUpload() {
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const queryClient = useQueryClient();
  const pollTimers = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());

  const updateUpload = (id: string, patch: Partial<UploadState>) => {
    setUploads((prev) =>
      prev.map((u) => (u.id === id ? { ...u, ...patch } : u))
    );
  };

  const removeUpload = (id: string) => {
    setTimeout(() => {
      setUploads((prev) => prev.filter((u) => u.id !== id));
      const timer = pollTimers.current.get(id);
      if (timer) {
        clearInterval(timer);
        pollTimers.current.delete(id);
      }
    }, 3000);
  };

  const pollUntilReady = (uploadId: string, fileId: string) => {
    updateUpload(uploadId, { status: "processing", progress: 100 });

    const timer = setInterval(async () => {
      const key = localStorage.getItem("api_key") ?? "";
      const res = await fetch(`/api/files/${fileId}`, {
        headers: { "x-api-key": key },
      });
      if (!res.ok) return;
      const file = await res.json();

      if (file.status === "ready") {
        clearInterval(timer);
        pollTimers.current.delete(uploadId);
        updateUpload(uploadId, { status: "done" });
        queryClient.invalidateQueries({ queryKey: ["files"] });
        queryClient.invalidateQueries({ queryKey: ["quota"] });
        removeUpload(uploadId);
      } else if (file.status === "infected" || file.status === "failed") {
        clearInterval(timer);
        pollTimers.current.delete(uploadId);
        updateUpload(uploadId, {
          status: "error",
          error: file.status === "infected" ? "Malware detected" : "Processing failed",
        });
        removeUpload(uploadId);
      }
    }, 2000);

    pollTimers.current.set(uploadId, timer);
  };

  const uploadSingle = useCallback(async (file: File) => {
    const id = crypto.randomUUID();
    const controller = new AbortController();

    setUploads((prev) => [
      ...prev,
      { id, filename: file.name, progress: 0, status: "uploading", abort: () => controller.abort() },
    ]);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const key = localStorage.getItem("api_key") ?? "";
      const xhr = new XMLHttpRequest();

      await new Promise<void>((resolve, reject) => {
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            updateUpload(id, { progress: Math.round((e.loaded / e.total) * 100) });
          }
        };
        xhr.onload = () => {
          if (xhr.status === 202 || xhr.status === 200) resolve();
          else reject(new Error(JSON.parse(xhr.responseText)?.error ?? "Upload failed"));
        };
        xhr.onerror = () => reject(new Error("Network error"));
        controller.signal.addEventListener("abort", () => xhr.abort());

        xhr.open("POST", "/api/upload");
        xhr.setRequestHeader("x-api-key", key);
        xhr.send(formData);
      });

      const result = JSON.parse(xhr.responseText);
      pollUntilReady(id, result.fileId);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed";
      updateUpload(id, { status: "error", error: message });
      toast.error(`Upload failed: ${message}`);
      removeUpload(id);
    }
  }, []);

  const uploadChunked = useCallback(async (file: File) => {
    const id = crypto.randomUUID();
    const controller = new AbortController();

    setUploads((prev) => [
      ...prev,
      { id, filename: file.name, progress: 0, status: "uploading", abort: () => controller.abort() },
    ]);

    try {
      const key = localStorage.getItem("api_key") ?? "";
      const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

      // Compute SHA-256 over the full file before upload.
      // Web Crypto is synchronous in terms of memory — the File is already
      // available locally, so this doesn't add a network round-trip.
      const fileBuffer = await file.arrayBuffer();
      const hashBuffer = await crypto.subtle.digest("SHA-256", fileBuffer);
      const sha256Hash = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      // Init session
      const initRes = await fetch("/api/upload/chunked/init", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": key },
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type || "application/octet-stream",
          totalSize: file.size,
          chunkSize: CHUNK_SIZE,
        }),
        signal: controller.signal,
      });
      if (!initRes.ok) throw new Error("Failed to init chunked upload");
      const { uploadId } = await initRes.json();

      // Upload chunks (max 3 concurrent)
      const CONCURRENCY = 3;
      let completed = 0;

      const uploadChunk = async (index: number) => {
        const start = index * CHUNK_SIZE;
        const chunk = file.slice(start, start + CHUNK_SIZE);
        const form = new FormData();
        form.append("chunk", chunk, `chunk-${index}`);

        const res = await fetch(`/api/upload/chunked/${uploadId}/chunk/${index}`, {
          method: "PUT",
          headers: { "x-api-key": key },
          body: form,
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Chunk ${index} failed`);
        completed++;
        updateUpload(id, { progress: Math.round((completed / totalChunks) * 95) });
      };

      // Process in batches
      for (let i = 0; i < totalChunks; i += CONCURRENCY) {
        const batch = Array.from({ length: Math.min(CONCURRENCY, totalChunks - i) }, (_, j) =>
          uploadChunk(i + j)
        );
        await Promise.all(batch);
      }

      // Complete — send the pre-computed hash so the server can deduplicate
      const completeRes = await fetch(`/api/upload/chunked/${uploadId}/complete`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": key },
        body: JSON.stringify({ sha256Hash }),
        signal: controller.signal,
      });
      if (!completeRes.ok) throw new Error("Failed to complete upload");

      const result = await completeRes.json();
      queryClient.invalidateQueries({ queryKey: ["files"] });
      queryClient.invalidateQueries({ queryKey: ["quota"] });

      // Poll until scan + processing completes (same as single upload)
      if (result.fileId) {
        pollUntilReady(id, result.fileId);
      } else {
        updateUpload(id, { status: "done", progress: 100 });
        toast.success(`${file.name} uploaded`);
        removeUpload(id);
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        updateUpload(id, { status: "error", error: "Cancelled" });
      } else {
        const message = err instanceof Error ? err.message : "Upload failed";
        updateUpload(id, { status: "error", error: message });
        toast.error(`Upload failed: ${message}`);
      }
      removeUpload(id);
    }
  }, []);

  const upload = useCallback(
    (file: File) => {
      if (file.size >= CHUNK_THRESHOLD) {
        uploadChunked(file);
      } else {
        uploadSingle(file);
      }
    },
    [uploadSingle, uploadChunked]
  );

  return { upload, uploads };
}
