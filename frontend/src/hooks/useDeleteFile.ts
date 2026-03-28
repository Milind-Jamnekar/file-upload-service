import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";

export function useDeleteFile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await api.files({ id }).delete();
      if (error) throw new Error((error as { value?: { error?: string } }).value?.error ?? "Delete failed");
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["files"] });
      queryClient.invalidateQueries({ queryKey: ["quota"] });
      toast.success("File deleted");
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });
}
