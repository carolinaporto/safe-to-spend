import {
  MutationCache,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query";

import { pushToast } from "../components/Toast";
import { errorMessage } from "../i18n/errors";
import { t } from "../i18n";
import { ApiError } from "./api";

function message(err: unknown): string {
  return errorMessage(err);
}

export const queryClient = new QueryClient({
  // Surface every failed read/write as a toast — a 401 is handled by the auth
  // layer (redirect to login), so don't double-report it.
  // A query with `meta: { silent: true }` shows its own error instead.
  queryCache: new QueryCache({
    onError: (err, query) => {
      if (query.meta?.silent) return;
      if (!(err instanceof ApiError) || err.status !== 401) {
        pushToast("error", message(err));
      }
    },
  }),
  mutationCache: new MutationCache({
    onSuccess: () => pushToast("success", t("common.saved")),
    onError: (err) => {
      if (!(err instanceof ApiError) || err.status !== 401) {
        pushToast("error", message(err));
      }
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
