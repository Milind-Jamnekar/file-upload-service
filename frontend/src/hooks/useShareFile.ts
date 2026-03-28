import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";

export function useShareFile() {
  return useMutation({
    mutationFn: async ({
      id,
      ttlSeconds,
      maxDownloads,
    }: {
      id: string;
      ttlSeconds: number;
      maxDownloads?: number;
    }) => {
      const { data, error } = await api.files({ id }).share.post({
        ttlSeconds,
        maxDownloads,
      });
      if (error) throw new Error((error as { value?: { error?: string } }).value?.error ?? "Share failed");
      return data;
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });
}
