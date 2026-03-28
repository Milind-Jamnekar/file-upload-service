import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function useFiles(page = 1, limit = 20) {
  return useQuery({
    queryKey: ["files", page],
    queryFn: async () => {
      const { data, error } = await api.files.get({
        query: { page: String(page), limit: String(limit) },
      });
      if (error) throw new Error((error as { value?: { error?: string } }).value?.error ?? "Failed to load files");
      return data;
    },
    // Auto-poll while any file is still pending (being scanned/processed)
    refetchInterval(query) {
      const files = query.state.data?.data ?? [];
      return files.some((f) => f.status === "pending") ? 2000 : false;
    },
  });
}
