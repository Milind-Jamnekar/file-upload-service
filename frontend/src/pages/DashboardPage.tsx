import { useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { DropZone } from "@/components/upload/DropZone";
import { UploadQueue } from "@/components/upload/UploadQueue";
import { FileTable } from "@/components/files/FileTable";
import { QuotaBar } from "@/components/quota/QuotaBar";
import { useFiles } from "@/hooks/useFiles";
import { useUpload } from "@/hooks/useUpload";

const PAGE_LIMIT = 20;

export function DashboardPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useFiles(page, PAGE_LIMIT);
  const { upload, uploads } = useUpload();

  const files = data?.data ?? [];
  const hasMore = files.length === PAGE_LIMIT;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Upload and manage your files</p>
        </div>

        {/* Upload + Quota row */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <DropZone onFiles={(files) => files.forEach(upload)} />
          </div>
          <div>
            <QuotaBar />
          </div>
        </div>

        {/* Active uploads */}
        {uploads.length > 0 && <UploadQueue uploads={uploads} />}

        {/* File list */}
        <div className="space-y-3">
          <h2 className="text-base font-medium">Your Files</h2>
          <FileTable
            files={files}
            isLoading={isLoading}
            page={page}
            onPageChange={setPage}
            hasMore={hasMore}
          />
        </div>
      </div>
    </AppShell>
  );
}
