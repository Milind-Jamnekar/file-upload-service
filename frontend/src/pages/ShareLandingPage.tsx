import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Download, FileIcon, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ShareInfo {
  downloadUrl: string;
  filename: string;
}

export function ShareLandingPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [info, setInfo] = useState<ShareInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!token) return;
    fetch(`/api/files/share/${token}`)
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? "Link not found or expired");
        }
        return res.json() as Promise<ShareInfo>;
      })
      .then((data) => {
        setInfo(data);
        setState("ready");
      })
      .catch((err: Error) => {
        setErrorMsg(err.message);
        setState("error");
      });
  }, [token]);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border bg-card shadow-lg p-8 flex flex-col items-center gap-5 text-center">
        {state === "loading" && (
          <>
            <Loader2 className="h-10 w-10 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Verifying share link…</p>
          </>
        )}

        {state === "error" && (
          <>
            <XCircle className="h-10 w-10 text-destructive" />
            <div>
              <p className="font-semibold text-destructive">Link unavailable</p>
              <p className="text-sm text-muted-foreground mt-1">{errorMsg}</p>
            </div>
          </>
        )}

        {state === "ready" && info && (
          <>
            <div className="rounded-full bg-primary/10 p-4">
              <FileIcon className="h-8 w-8 text-primary" />
            </div>
            <div>
              <p className="font-semibold break-all">{info.filename}</p>
              <p className="text-xs text-muted-foreground mt-1">Shared file · click to download</p>
            </div>
            <Button className="w-full gap-2" onClick={() => window.open(info.downloadUrl, "_blank")}>
              <Download className="h-4 w-4" />
              Download
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
