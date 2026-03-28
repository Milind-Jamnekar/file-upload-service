import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function useQuota() {
  return useQuery({
    queryKey: ["quota"],
    queryFn: async () => {
      const { data, error } = await api.files.quota.usage.get();
      if (error) throw error;
      return data;
    },
    refetchInterval: 10_000,
    staleTime: 0,
  });
}
