import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function useFile(id: string | null) {
  return useQuery({
    queryKey: ["file", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await api.files({ id: id! }).get();
      if (error) throw new Error((error as { value?: { error?: string } }).value?.error ?? "File not found");
      return data;
    },
    refetchInterval(query) {
      const file = query.state.data as any;
      // Poll while pending, or ready but metadata not yet extracted
      if (!file) return false;
      if (file.status === "pending") return 2000;
      if (file.status === "ready" && !file.metadata) return 3000;
      return false;
    },
  });
}
