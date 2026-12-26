import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api, apiForm } from "./api";
import type {
  Account,
  BankConnections,
  ByCategory,
  CardPanel,
  CashflowMonth,
  Category,
  DashboardBalances,
  DashboardOverview,
  ImportCommitResult,
  ImportPreview,
  IncomeSummary,
  MerchantRule,
  MonthBudget,
  MonthlySummary,
  MonthPace,
  MonthSummary,
  MovedToSavings,
  Person,
  PersonBalance,
  Plan,
  PlanConfig,
  PlanUpdate,
  Projection,
  RecurringRule,
  ReviewQueue,
  Transaction,
  TransactionPage,
  Transfer,
  TransferSummary,
  WisePreview,
} from "./types";

// ---------------------------------------------------------------- accounts

export function useAccounts() {
  return useQuery({
    queryKey: ["accounts"],
    queryFn: () => api<Account[]>("/api/accounts"),
  });
}

function invalidateLedger(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["accounts"] });
  qc.invalidateQueries({ queryKey: ["transactions"] });
  qc.invalidateQueries({ queryKey: ["dashboard"] });
  qc.invalidateQueries({ queryKey: ["review-queue"] });
  qc.invalidateQueries({ queryKey: ["budgets"] });
  qc.invalidateQueries({ queryKey: ["people"] });
  qc.invalidateQueries({ queryKey: ["transfers"] });
  qc.invalidateQueries({ queryKey: ["income"] });
}

export function useSaveAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id?: number } & Record<string, unknown>) => {
      const { id, ...body } = input;
      return id
        ? api<Account>(`/api/accounts/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          })
        : api<Account>("/api/accounts", {
            method: "POST",
            body: JSON.stringify(body),
          });
    },
    onSuccess: () => invalidateLedger(qc),
  });
}

export function useDeleteAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<void>(`/api/accounts/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidateLedger(qc),
  });
}

// -------------------------------------------------------------- categories

export function useCategories() {
  return useQuery({
    queryKey: ["categories"],
    queryFn: () => api<Category[]>("/api/categories"),
  });
}

export function useSaveCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id?: number } & Record<string, unknown>) => {
      const { id, ...body } = input;
      return id
        ? api<Category>(`/api/categories/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          })
        : api<Category>("/api/categories", {
            method: "POST",
            body: JSON.stringify(body),
          });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["categories"] });
      qc.invalidateQueries({ queryKey: ["transactions"] });
    },
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<void>(`/api/categories/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["categories"] }),
  });
}

// ------------------------------------------------------------ transactions

export interface TransactionFilters {
  from?: string;
  to?: string;
  account?: number;
  category?: number;
  kind?: string;
  currency?: string;
  nature?: string;
  q?: string;
  needs_review?: boolean;
  page?: number;
  page_size?: number;
}

export function filtersToParams(filters: TransactionFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "" && value !== null) {
      params.set(key, String(value));
    }
  }
  return params.toString();
}

export function useTransactions(filters: TransactionFilters) {
  const query = filtersToParams(filters);
  return useQuery({
    queryKey: ["transactions", query],
    queryFn: () => api<TransactionPage>(`/api/transactions?${query}`),
    placeholderData: (prev) => prev,
  });
}

export function useCreateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<Transaction>("/api/transactions", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidateLedger(qc),
  });
}

export function useUpdateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: number } & Record<string, unknown>) =>
      api<Transaction>(`/api/transactions/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidateLedger(qc),
  });
}

export function useDeleteTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<void>(`/api/transactions/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidateLedger(qc),
  });
}

export function useBulkCategorize() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      transaction_ids: number[];
      category_id: number | null;
    }) =>
      api<{ updated: number }>("/api/transactions/bulk-categorize", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidateLedger(qc),
  });
}

// --------------------------------------------------------------- dashboard

export function useDashboardBalances() {
  return useQuery({
    queryKey: ["dashboard", "balances"],
    queryFn: () => api<DashboardBalances>("/api/dashboard/balances"),
  });
}

export function useOverview() {
  return useQuery({
    queryKey: ["dashboard", "overview"],
    queryFn: () => api<DashboardOverview>("/api/dashboard/overview"),
  });
}

export function useByCategory(params: { from?: string; to?: string } = {}) {
  const query = filtersToParams(params);
  return useQuery({
    queryKey: ["dashboard", "by-category", query],
    queryFn: () => api<ByCategory>(`/api/dashboard/by-category?${query}`),
  });
}

export function useMonthSummary(month: string) {
  return useQuery({
    queryKey: ["dashboard", "month", month],
    queryFn: () =>
      api<MonthSummary>(`/api/dashboard/month?month=${month}`),
    placeholderData: (prev) => prev,
  });
}

export function useCashflow(months = 12) {
  return useQuery({
    queryKey: ["dashboard", "cashflow", months],
    queryFn: () =>
      api<{ months: CashflowMonth[] }>(
        `/api/dashboard/cashflow?months=${months}`,
      ),
  });
}

export function useMonthPace() {
  return useQuery({
    queryKey: ["dashboard", "month-pace"],
    queryFn: () => api<MonthPace>("/api/dashboard/month-pace"),
  });
}

export function useProjection() {
  return useQuery({
    queryKey: ["dashboard", "projection"],
    queryFn: () => api<Projection>("/api/dashboard/projection"),
  });
}

// ----------------------------------------------------------------- budgets

export function useBudget(month: string) {
  return useQuery({
    queryKey: ["budgets", month],
    queryFn: () => api<MonthBudget>(`/api/budgets/${month}`),
  });
}

export function useSaveBudget(month: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      entries: {
        category_id: number | null;
        amount_usd: string;
        rollover: boolean;
      }[],
    ) =>
      api<MonthBudget>(`/api/budgets/${month}`, {
        method: "PUT",
        body: JSON.stringify({ entries }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["budgets"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useCopyBudget(month: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<MonthBudget>(`/api/budgets/${month}/copy-from-previous`, {
        method: "POST",
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["budgets"] }),
  });
}

// ------------------------------------------------------------- plan config

export function usePlanConfig() {
  return useQuery({
    queryKey: ["plan-config"],
    queryFn: () => api<PlanConfig>("/api/plan-config"),
  });
}

export function useSavePlanConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<PlanConfig>) =>
      api<PlanConfig>("/api/plan-config", {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["plan-config"] });
      qc.invalidateQueries({ queryKey: ["plan"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

// -------------------------------------------------------------- the plan
// Base currency, budget mode and its numbers (docs/MULTIUSER.md, M3).

export function usePlan() {
  return useQuery({
    queryKey: ["plan"],
    queryFn: () => api<Plan>("/api/plan"),
  });
}

function invalidatePlan(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["plan"] });
  qc.invalidateQueries({ queryKey: ["plan-config"] });
  qc.invalidateQueries({ queryKey: ["plan-month"] });
  qc.invalidateQueries({ queryKey: ["categories"] });
  invalidateLedger(qc);
}

export function useSavePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PlanUpdate) =>
      api<Plan>("/api/plan", { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: (plan) => {
      qc.setQueryData(["plan"], plan);
      invalidatePlan(qc);
    },
  });
}

/** True when income can be explicitly added to the pot: pot mode with a
 *  stated amount (with a pot made of balances, income already counts). */
export function useCanAddToPot(): boolean {
  const plan = usePlan();
  return plan.data?.mode === "pot" && plan.data.pot.source === "amount";
}

/** The monthly mode's month, past months and savings. Only fetched in the
 *  monthly mode (the endpoint answers 409 otherwise). */
export function useMonthlySummary(enabled: boolean) {
  return useQuery({
    queryKey: ["plan-month"],
    queryFn: () => api<MonthlySummary>("/api/plan/month"),
    enabled,
  });
}

export function useRecordSavings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { from_account_id: number; month?: string }) =>
      api<MovedToSavings>("/api/plan/savings", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidatePlan(qc),
  });
}

export function useSweepLeftover() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { from_account_id: number; month: string }) =>
      api<MovedToSavings>("/api/plan/sweep", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidatePlan(qc),
  });
}

export function useAddToPot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      account_id: number;
      amount: string;
      date?: string;
      description?: string;
    }) =>
      api<Transaction>("/api/plan/pot-additions", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidatePlan(qc),
  });
}

// ----------------------------------------------------------- merchant rules

export function useMerchantRules() {
  return useQuery({
    queryKey: ["merchant-rules"],
    queryFn: () => api<MerchantRule[]>("/api/merchant-rules"),
  });
}

export function useSaveMerchantRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id?: number } & Record<string, unknown>) => {
      const { id, ...body } = input;
      return id
        ? api<MerchantRule>(`/api/merchant-rules/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          })
        : api<MerchantRule>("/api/merchant-rules", {
            method: "POST",
            body: JSON.stringify(body),
          });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["merchant-rules"] }),
  });
}

export function useDeleteMerchantRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<void>(`/api/merchant-rules/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["merchant-rules"] }),
  });
}

export function suggestRule(merchantRaw: string) {
  return api<{
    pattern: string;
    match_type: string;
    merchant_clean: string | null;
  }>(`/api/merchant-rules/suggest?merchant_raw=${encodeURIComponent(merchantRaw)}`);
}

// ----------------------------------------------------------------- imports

function importForm(
  accountId: number,
  parser: string,
  file: File,
  extra: Record<string, string> = {},
): FormData {
  const form = new FormData();
  form.set("account_id", String(accountId));
  if (parser) form.set("parser", parser);
  form.set("file", file);
  for (const [k, v] of Object.entries(extra)) form.set(k, v);
  return form;
}

export function useImportPreview() {
  return useMutation({
    meta: { readOnly: true, silent: true },
    mutationFn: ({
      accountId,
      parser,
      file,
    }: {
      accountId: number;
      parser: string;
      file: File;
    }) =>
      apiForm<ImportPreview>(
        "/api/imports/preview",
        importForm(accountId, parser, file),
      ),
  });
}

// --------------------------------------------------- bank connections

export function useConnections() {
  return useQuery({
    queryKey: ["connections"],
    queryFn: () => api<BankConnections>("/api/connections"),
  });
}

export function useConnectWise() {
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (token: string) =>
      api("/api/connections/wise", {
        method: "PUT",
        body: JSON.stringify({ token }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["connections"] }),
  });
}

export function useDisconnectWise() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api("/api/connections/wise", { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["connections"] }),
  });
}

export function useWisePreview() {
  return useMutation({
    meta: { readOnly: true, silent: true },
    mutationFn: ({ accountId, since }: { accountId: number; since?: string }) =>
      api<WisePreview>("/api/imports/wise/preview", {
        method: "POST",
        body: JSON.stringify({ account_id: accountId, since: since || null }),
      }),
  });
}

export function useWiseCommit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      accountId: number;
      since: string;
      until: string;
      overrides: Record<string, number | null>;
      skip: string[];
    }) =>
      api<ImportCommitResult>("/api/imports/wise/commit", {
        method: "POST",
        body: JSON.stringify({
          account_id: body.accountId,
          since: body.since,
          until: body.until,
          overrides: body.overrides,
          skip: body.skip,
        }),
      }),
    onSuccess: () => {
      invalidateLedger(qc);
      qc.invalidateQueries({ queryKey: ["review-queue"] });
      qc.invalidateQueries({ queryKey: ["merchant-rules"] });
      qc.invalidateQueries({ queryKey: ["connections"] });
    },
  });
}

export function useImportCommit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      accountId,
      parser,
      file,
      overrides,
      skip,
    }: {
      accountId: number;
      parser: string;
      file: File;
      overrides: Record<string, number | null>;
      skip: string[];
    }) =>
      apiForm<ImportCommitResult>(
        "/api/imports/commit",
        importForm(accountId, parser, file, {
          overrides: JSON.stringify(overrides),
          skip: JSON.stringify(skip),
        }),
      ),
    onSuccess: () => {
      invalidateLedger(qc);
      qc.invalidateQueries({ queryKey: ["review-queue"] });
      qc.invalidateQueries({ queryKey: ["merchant-rules"] });
    },
  });
}

export function useReviewQueue() {
  return useQuery({
    queryKey: ["review-queue"],
    queryFn: () => api<ReviewQueue>("/api/imports/review-queue"),
  });
}

/** Imported rows waiting for a category that read as money between the
 *  user's own accounts. */
export function useOwnTransferCandidates() {
  return useQuery({
    queryKey: ["review-queue", "own-transfers"],
    queryFn: () => api<{ count: number }>("/api/transfers/own-candidates"),
  });
}

export function useAdoptOwnTransfers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ converted: number; paired: number }>("/api/transfers/adopt-own", {
        method: "POST",
      }),
    onSuccess: () => invalidateLedger(qc),
  });
}

// ------------------------------------------------------------------ people

export function usePeople() {
  return useQuery({
    queryKey: ["people", "list"],
    queryFn: () => api<Person[]>("/api/people"),
  });
}

export function usePeopleBalances() {
  return useQuery({
    queryKey: ["people", "balances"],
    queryFn: () => api<PersonBalance[]>("/api/people/balances"),
  });
}

export function useSavePerson() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id?: number } & Record<string, unknown>) => {
      const { id, ...body } = input;
      return id
        ? api<Person>(`/api/people/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          })
        : api<Person>("/api/people", {
            method: "POST",
            body: JSON.stringify(body),
          });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["people"] }),
  });
}

export function useDeletePerson() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<void>(`/api/people/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["people"] }),
  });
}

export function useSettlePerson() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, account_id }: { id: number; account_id: number }) =>
      api<Transaction>(`/api/people/${id}/settle`, {
        method: "POST",
        body: JSON.stringify({ account_id }),
      }),
    onSuccess: () => invalidateLedger(qc),
  });
}

// --------------------------------------------------------------- transfers

export function useTransfers() {
  return useQuery({
    queryKey: ["transfers", "list"],
    queryFn: () => api<Transfer[]>("/api/transfers"),
  });
}

export function useTransferSummary() {
  return useQuery({
    queryKey: ["transfers", "summary"],
    queryFn: () => api<TransferSummary>("/api/transfers/summary"),
  });
}

export function useCreateTransfer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<Transfer>("/api/transfers", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidateLedger(qc),
  });
}

export function useUpdateTransfer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: number } & Record<string, unknown>) =>
      api<Transfer>(`/api/transfers/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidateLedger(qc),
  });
}

export function useDeleteTransfer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<void>(`/api/transfers/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidateLedger(qc),
  });
}

// --------------------------------------------------------- recurring rules

export function useRecurringRules() {
  return useQuery({
    queryKey: ["recurring-rules"],
    queryFn: () => api<RecurringRule[]>("/api/recurring-rules"),
  });
}

export function useSaveRecurringRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id?: number } & Record<string, unknown>) => {
      const { id, ...body } = input;
      return id
        ? api<RecurringRule>(`/api/recurring-rules/${id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          })
        : api<RecurringRule>("/api/recurring-rules", {
            method: "POST",
            body: JSON.stringify(body),
          });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recurring-rules"] }),
  });
}

export function useDeleteRecurringRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<void>(`/api/recurring-rules/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recurring-rules"] }),
  });
}

export function useRunRecurringRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      api<{ generated: number }>(`/api/recurring-rules/${id}/run`, {
        method: "POST",
      }),
    onSuccess: () => {
      invalidateLedger(qc);
      qc.invalidateQueries({ queryKey: ["recurring-rules"] });
    },
  });
}

// ------------------------------------------------------------------ income

export function useIncomeSummary() {
  return useQuery({
    queryKey: ["income", "summary"],
    queryFn: () => api<IncomeSummary>("/api/income/summary"),
  });
}

// ------------------------------------------------------------------- cards

export function useCards() {
  return useQuery({
    queryKey: ["dashboard", "cards"],
    queryFn: () => api<CardPanel[]>("/api/dashboard/cards"),
  });
}
