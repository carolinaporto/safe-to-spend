import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./api";

export interface FeedbackItem {
  id: number;
  message: string;
  page: string;
  created_at: string;
  done_at: string | null;
  user_name: string | null;
  user_email: string | null;
}

export function useSendFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { message: string; page: string }) =>
      api<{ id: number }>("/api/feedback", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "feedback"] }),
  });
}

/** Admins only (the route answers 404 to anyone else). */
export function useFeedbackList(enabled = true) {
  return useQuery({
    queryKey: ["admin", "feedback"],
    queryFn: () => api<FeedbackItem[]>("/api/admin/feedback"),
    enabled,
  });
}

export function useMarkFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, done }: { id: number; done: boolean }) =>
      api<void>(`/api/admin/feedback/${id}/done`, {
        method: "POST",
        body: JSON.stringify({ done }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "feedback"] }),
  });
}
