import {
  ArrowsLeftRight,
  CaretDown,
  DownloadSimple,
  FunnelSimple,
  PencilSimple,
  TrashSimple,
  UploadSimple,
  UsersThree,
  Warning,
} from "@phosphor-icons/react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type RowSelectionState,
} from "@tanstack/react-table";
import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import styled, { useTheme } from "styled-components";

import { DecimalInput } from "../components/DecimalInput";
import { PotToggle } from "../components/plan/PotToggle";
import { ReviewQueue } from "../components/ReviewQueue";
import { Sheet } from "../components/Sheet";
import {
  Badge,
  Button,
  Card,
  ErrorText,
  Field,
  FieldLabel,
  GhostButton,
  Input,
  Muted,
  Num,
  PageTitle,
  Row,
  Select,
  Stack,
  Table,
  TableScroll,
  Td,
  Th,
} from "../components/ui";
import { useT, type TKey } from "../i18n";
import { errorText, type UiError } from "../i18n/errors";
import { getToken } from "../lib/api";
import { formatDate, formatMoney, getBaseCurrency } from "../lib/format";
import { useMeta } from "../lib/meta";
import {
  filtersToParams,
  suggestRule,
  useAccounts,
  useBulkCategorize,
  useCanAddToPot,
  useCategories,
  useDeleteTransaction,
  useSaveMerchantRule,
  useTransactions,
  useUpdateTransaction,
  type TransactionFilters,
} from "../lib/queries";
import type { Theme } from "../theme";
import type { Category, Transaction } from "../lib/types";
import { ledgerPath, settingsPath, type LedgerTab } from "../lib/routes";
import { useMediaQuery } from "../lib/useMediaQuery";
import { ImportView } from "./Import";
import { IncomeView } from "./Income";
import { PeopleBalances } from "./People";
import { TransfersView } from "./Transfers";
import { revealElement } from "./ledger/focus";
import {
  LedgerTabs,
  panelId,
  parseLedgerTab,
  tabId,
} from "./ledger/LedgerTabs";
import { TxCards } from "./ledger/TxCards";

const FilterGrid = styled.div<{ $stacked: boolean }>`
  display: grid;
  grid-template-columns: ${({ $stacked }) =>
    $stacked ? "1fr" : "repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr))"};
  gap: ${({ theme, $stacked }) => ($stacked ? theme.space.md : theme.space.sm)};
`;

/** In the wide filter column each control gets a visible label. */
function FilterField({
  stacked,
  label,
  children,
}: {
  stacked: boolean;
  label: string;
  children: ReactNode;
}) {
  if (!stacked) return <>{children}</>;
  return (
    <Field>
      <FieldLabel as="span" aria-hidden>
        {label}
      </FieldLabel>
      {children}
    </Field>
  );
}

const FILTER_KEYS = [
  "from",
  "to",
  "account",
  "category",
  "currency",
  "nature",
  "q",
] as const satisfies readonly (keyof TransactionFilters)[];

const SOURCE: Record<string, TKey> = {
  manual: "review.source.manual",
  csv: "review.source.csv",
  api: "review.source.api",
};

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.md};
  flex-wrap: wrap;

  h1 {
    margin-bottom: 0;
  }
`;

const FilterToggle = styled(GhostButton)`
  align-self: flex-start;
`;

const FilterCount = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

const Caret = styled(CaretDown)<{ $open: boolean }>`
  transform: rotate(${({ $open }) => ($open ? "180deg" : "0deg")});
  transition: transform 0.15s ease;

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

/**
 * ≥1440: filters | list | edit panel (panel only while editing).
 * ≥1920: wider columns, list capped, third column always present.
 */
const WideGrid = styled.div<{ $side: boolean; $xxl: boolean }>`
  display: grid;
  gap: ${({ theme }) => theme.space.lg};
  align-items: start;
  grid-template-columns: ${({ $side, $xxl }) =>
    $xxl
      ? "17.5rem minmax(0, 68.75rem) 23.75rem"
      : $side
        ? "16.25rem minmax(0, 1fr) 21.25rem"
        : "16.25rem minmax(0, 1fr)"};
`;

const FilterColumn = styled.section`
  position: sticky;
  top: ${({ theme }) => theme.space.lg};
`;

const SideColumn = styled.aside`
  position: sticky;
  top: ${({ theme }) => theme.space.lg};
`;

const SideHint = styled(Muted)`
  padding: ${({ theme }) => theme.space.lg};
  border: 1px dashed ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.md};
`;

const Bar = styled(Row)`
  justify-content: space-between;
`;

const InlineSelect = styled(Select)`
  padding: ${({ theme }) => `${theme.space.xxs} ${theme.space.xs}`};
  font-size: ${({ theme }) => theme.fontSize.xs};
  max-width: 11rem;
`;

const CategorySelect = styled(InlineSelect)<{ $nature?: keyof Theme["nature"] }>`
  color: ${({ theme, $nature }) =>
    $nature ? theme.nature[$nature] : theme.color.text};
`;

const Amount = styled(Num)<{ $in: boolean }>`
  color: ${({ theme, $in }) => ($in ? theme.color.inflow : theme.color.text)};
`;

const ReviewBadge = styled(Badge)`
  color: ${({ theme }) => theme.color.warning};
  margin-left: ${({ theme }) => theme.space.xs};
`;

const RightTh = styled(Th)`
  text-align: right;
`;

const RightTd = styled(Td)`
  text-align: right;
`;

const NATURES = ["essential", "discretionary", "setup", "fee", "income"] as const;

const RulePrompt = styled(Card)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  flex-wrap: wrap;
  border-left: 3px solid ${({ theme }) => theme.color.primary};
`;

const emptyFilters: TransactionFilters = { page: 1, page_size: 50 };

const column = createColumnHelper<Transaction>();

const EditCard = styled(Card)<{ $side?: boolean }>`
  border-left: 3px solid ${({ theme }) => theme.color.primary};
  ${({ $side, theme }) =>
    $side &&
    `
    max-height: calc(100vh - 2 * ${theme.space.lg});
    overflow-y: auto;
  `}
`;

const SheetForm = styled.form``;

const EditGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr));
  gap: ${({ theme }) => theme.space.md};
`;

const MANUAL_KINDS = ["expense", "income", "adjustment"] as const;

/**
 * Edit form for one transaction. "card" sits above the list, "side" is the
 * sticky right-hand panel on wide screens, "sheet" goes inside the phone
 * bottom sheet (which already shows the heading).
 */
function EditTransactionPanel({
  txn,
  categories,
  onClose,
  variant = "card",
}: {
  txn: Transaction;
  categories: Category[];
  onClose: () => void;
  variant?: "card" | "side" | "sheet";
}) {
  const accounts = useAccounts();
  const update = useUpdateTransaction();
  const del = useDeleteTransaction();
  const t = useT();
  const [error, setError] = useState<UiError>(null);
  const [form, setForm] = useState({
    date: txn.date.slice(0, 10),
    account_id: String(txn.account_id),
    kind: txn.kind,
    direction: txn.direction,
    amount: txn.amount,
    category_id: txn.category_id ? String(txn.category_id) : "",
    merchant_clean: txn.merchant_clean ?? "",
    description: txn.description,
    notes: txn.notes,
  });

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await update.mutateAsync({
        id: txn.id,
        date: form.date,
        account_id: Number(form.account_id),
        kind: form.kind,
        direction:
          form.kind === "adjustment" || form.kind === "transfer"
            ? form.direction
            : undefined,
        amount: form.amount,
        category_id: form.category_id ? Number(form.category_id) : null,
        merchant_clean: form.merchant_clean || null,
        description: form.description,
        notes: form.notes,
      });
      onClose();
    } catch (err) {
      setError(err);
    }
  }

  async function remove() {
    if (!window.confirm(t("transactions.edit.confirmDelete"))) return;
    setError(null);
    try {
      await del.mutateAsync(txn.id);
      onClose();
    } catch (err) {
      setError(err);
    }
  }

  const body = (
      <Stack $gap="md">
        <Row $gap="sm">
          {variant !== "sheet" && (
            <strong>{t("transactions.edit.heading", { id: txn.id })}</strong>
          )}
          <Muted as="span">{t("transactions.edit.hint")}</Muted>
        </Row>
        <EditGrid>
          <Field>
            <FieldLabel>{t("transactions.edit.date")}</FieldLabel>
            <Input
              type="date"
              value={form.date}
              onChange={(e) => set("date", e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel>{t("transactions.edit.account")}</FieldLabel>
            <Select
              value={form.account_id}
              onChange={(e) => set("account_id", e.target.value)}
            >
              {(accounts.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("transactions.edit.kind")}</FieldLabel>
            <Select
              value={form.kind}
              onChange={(e) =>
                set("kind", e.target.value as Transaction["kind"])
              }
            >
              {(txn.kind === "transfer"
                ? [...MANUAL_KINDS, "transfer" as const]
                : MANUAL_KINDS
              ).map((k) => (
                <option key={k} value={k}>
                  {t(`transactions.kinds.${k}` as TKey)}
                </option>
              ))}
            </Select>
          </Field>
          {form.kind === "adjustment" && (
            <Field>
              <FieldLabel>{t("transactions.edit.direction")}</FieldLabel>
              <Select
                value={form.direction}
                onChange={(e) =>
                  set("direction", e.target.value as Transaction["direction"])
                }
              >
                <option value="out">{t("transactions.edit.dirOut")}</option>
                <option value="in">{t("transactions.edit.dirIn")}</option>
              </Select>
            </Field>
          )}
          <Field>
            <FieldLabel>{t("transactions.edit.amount", { currency: txn.currency })}</FieldLabel>
            <DecimalInput
              value={form.amount}
              onChange={(e) => set("amount", e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel>{t("transactions.edit.category")}</FieldLabel>
            <Select
              value={form.category_id}
              onChange={(e) => set("category_id", e.target.value)}
            >
              <option value="">{t("common.uncategorized")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("transactions.edit.merchant")}</FieldLabel>
            <Input
              value={form.merchant_clean}
              onChange={(e) => set("merchant_clean", e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel>{t("transactions.edit.note")}</FieldLabel>
            <Input
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </Field>
        </EditGrid>
        {error != null && <ErrorText>{errorText(error)}</ErrorText>}
        <Row $gap="sm">
          <Button type="submit" disabled={update.isPending}>
            {t("transactions.edit.save")}
          </Button>
          <GhostButton type="button" onClick={onClose}>
            {t("common.cancel")}
          </GhostButton>
          <GhostButton
            type="button"
            onClick={remove}
            disabled={del.isPending}
          >
            <TrashSimple size={14} /> {t("common.delete")}
          </GhostButton>
        </Row>
      </Stack>
  );

  if (variant === "sheet") return <SheetForm onSubmit={save}>{body}</SheetForm>;
  return (
    <EditCard
      as="form"
      onSubmit={save}
      $side={variant === "side"}
      aria-label={t("transactions.edit.heading", { id: txn.id })}
    >
      {body}
    </EditCard>
  );
}

function AllTransactionsView() {
  const [filters, setFilters] = useState<TransactionFilters>(emptyFilters);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [bulkCategory, setBulkCategory] = useState("");
  const [editing, setEditing] = useState<Transaction | null>(null);

  const accounts = useAccounts();
  const categories = useCategories();
  const page = useTransactions(filters);
  const update = useUpdateTransaction();
  const bulk = useBulkCategorize();
  const saveRule = useSaveMerchantRule();
  const meta = useMeta();
  const t = useT();
  const canAddToPot = useCanAddToPot();

  const [rulePrompt, setRulePrompt] = useState<{
    merchantRaw: string;
    categoryId: number;
  } | null>(null);

  const categorize = useCallback(
    (tx: Transaction, categoryId: number | null) => {
      update.mutate({ id: tx.id, category_id: categoryId });
      if (categoryId && tx.merchant_raw && !meta.demo_mode) {
        setRulePrompt({ merchantRaw: tx.merchant_raw, categoryId });
      }
    },
    [update, meta.demo_mode],
  );

  async function createRuleFromPrompt() {
    if (!rulePrompt) return;
    const suggestion = await suggestRule(rulePrompt.merchantRaw);
    await saveRule.mutateAsync({
      pattern: suggestion.pattern,
      match_type: suggestion.match_type,
      merchant_clean: suggestion.merchant_clean,
      category_id: rulePrompt.categoryId,
    });
    setRulePrompt(null);
  }

  const categoriesById = useMemo(() => {
    const map = new Map<number, Category>();
    (categories.data ?? []).forEach((c) => map.set(c.id, c));
    return map;
  }, [categories.data]);

  const accountName = useMemo(() => {
    const map = new Map<number, string>();
    (accounts.data ?? []).forEach((a) => map.set(a.id, a.name));
    return map;
  }, [accounts.data]);

  function setFilter<K extends keyof TransactionFilters>(
    key: K,
    value: TransactionFilters[K] | "",
  ) {
    setFilters((f) => ({
      ...f,
      page: 1,
      [key]: value === "" ? undefined : value,
    }));
    setRowSelection({});
  }

  const categoryOptions = categories.data ?? [];

  // Layout: phone cards < md; filters column + side edit panel ≥ xl;
  // extra columns, capped table and a fixed third column ≥ xxl.
  const theme = useTheme();
  const isPhone = useMediaQuery(`(max-width: ${theme.bp.md})`);
  const isXl = useMediaQuery(`(min-width: ${theme.bp.xl})`);
  const isXxl = useMediaQuery(`(min-width: ${theme.bp.xxl})`);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const editRef = useRef<HTMLDivElement>(null);

  function openEdit(tx: Transaction) {
    setEditing(tx);
    // Above the list (1024–1440): bring the form into view.
    if (!isPhone && !isXl) requestAnimationFrame(() => revealElement(editRef.current));
  }

  const activeFilterCount = FILTER_KEYS.filter(
    (k) => filters[k] !== undefined && filters[k] !== "",
  ).length;

  const columns = useMemo(
    () => [
      column.display({
        id: "select",
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label={t("transactions.col.selectPage")}
            checked={table.getIsAllRowsSelected()}
            onChange={table.getToggleAllRowsSelectedHandler()}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={t("transactions.col.selectRow", { id: row.original.id })}
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
          />
        ),
      }),
      column.accessor("date", {
        header: () => t("transactions.col.date"),
        cell: (info) => formatDate(info.getValue()),
      }),
      column.display({
        id: "merchant",
        header: () => t("transactions.col.merchant"),
        cell: ({ row }) => {
          const tx = row.original;
          return (
            <>
              {tx.merchant_clean || tx.merchant_raw || tx.description || "—"}
              {tx.needs_review && (
                <ReviewBadge>
                  <Warning size={12} weight="fill" /> {t("transactions.review")}
                </ReviewBadge>
              )}
            </>
          );
        },
      }),
      column.accessor("account_id", {
        header: () => t("transactions.col.account"),
        cell: (info) => accountName.get(info.getValue()) ?? info.getValue(),
      }),
      column.accessor("category_id", {
        header: () => t("transactions.col.category"),
        cell: ({ row }) => {
          const tx = row.original;
          const category = tx.category_id
            ? categoriesById.get(tx.category_id)
            : undefined;
          return (
            <CategorySelect
              value={tx.category_id ?? ""}
              $nature={category?.nature}
              onChange={(e) =>
                categorize(
                  tx,
                  e.target.value ? Number(e.target.value) : null,
                )
              }
            >
              <option value="">{t("common.uncategorized")}</option>
              {categoryOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </CategorySelect>
          );
        },
      }),
      column.display({
        id: "split",
        header: () => t("transactions.ledger.split"),
        cell: ({ row }) =>
          row.original.shares.length > 0 ? (
            <Badge>
              <UsersThree size={12} aria-hidden /> {t("transactions.ledger.split")}
            </Badge>
          ) : null,
      }),
      column.accessor("source", {
        header: () => t("transactions.ledger.source"),
        cell: (info) => {
          const src = info.getValue();
          return <Badge>{src in SOURCE ? t(SOURCE[src]) : src}</Badge>;
        },
      }),
      column.accessor("amount", {
        header: () => <span>{t("transactions.col.amount")}</span>,
        cell: ({ row }) => {
          const tx = row.original;
          return (
            <Amount $in={tx.direction === "in"}>
              {tx.direction === "in" ? "+" : "−"}
              {formatMoney(tx.amount, tx.currency)}
            </Amount>
          );
        },
      }),
      column.accessor("amount_usd", {
        header: () => (
          <span>{t("transactions.col.inBase", { currency: getBaseCurrency() })}</span>
        ),
        cell: ({ row }) => (
          <Amount $in={row.original.direction === "in"}>
            {formatMoney(row.original.amount_usd)}
          </Amount>
        ),
      }),
      column.display({
        id: "edit",
        header: "",
        cell: ({ row }) => {
          const tx = row.original;
          if (meta.demo_mode) return null;
          // A paired transfer is edited from Transferências; a lone leg (an
          // imported card payment whose other side isn't in yet) is editable
          // here, e.g. to turn a wrong guess back into an expense.
          if (tx.kind === "transfer" && tx.transfer_group_id) {
            return (
              <Muted as="span" title={t("transactions.transferHint")}>
                <ArrowsLeftRight size={14} /> {t("transactions.transfer")}
              </Muted>
            );
          }
          const edit = (
            <GhostButton
              type="button"
              aria-label={t("transactions.editRow", { id: tx.id })}
              onClick={() => openEdit(tx)}
            >
              <PencilSimple size={14} />
            </GhostButton>
          );
          if (tx.kind !== "income" || !canAddToPot) return edit;
          return (
            <Row $gap="xs">
              <PotToggle
                inPot={tx.adds_to_pot}
                disabled={update.isPending}
                onToggle={() =>
                  update.mutate({ id: tx.id, adds_to_pot: !tx.adds_to_pot })
                }
              />
              {edit}
            </Row>
          );
        },
      }),
    ],
    [
      accountName,
      categoriesById,
      categoryOptions,
      categorize,
      meta.demo_mode,
      canAddToPot,
      update,
      t,
      isPhone,
      isXl,
    ],
  );

  const rows = page.data?.items ?? [];

  const table = useReactTable({
    data: rows,
    columns,
    state: {
      rowSelection,
      columnVisibility: { split: isXxl, source: isXxl },
    },
    getRowId: (r) => String(r.id),
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
  });

  const selectedIds = Object.keys(rowSelection).map(Number);

  async function exportCsv() {
    const query = filtersToParams({
      ...filters,
      page: undefined,
      page_size: undefined,
    });
    const res = await fetch(
      `${import.meta.env.VITE_API_BASE_URL ?? ""}/api/transactions/export?${query}`,
      { headers: { Authorization: `Bearer ${getToken() ?? ""}` } },
    );
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "transactions.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const total = page.data?.total ?? 0;
  const pageNum = filters.page ?? 1;
  const pageSize = filters.page_size ?? 50;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const visibleColumns = table.getVisibleLeafColumns().length;

  const rightAlign = new Set(["amount", "amount_usd"]);

  const stacked = isXl;
  const filterFields = (
    <FilterGrid $stacked={stacked} id={filtersId}>
      <FilterField stacked={stacked} label={t("transactions.filter.from")}>
        <Input
          type="date"
          aria-label={t("transactions.filter.from")}
          value={filters.from ?? ""}
          onChange={(e) => setFilter("from", e.target.value)}
        />
      </FilterField>
      <FilterField stacked={stacked} label={t("transactions.filter.to")}>
        <Input
          type="date"
          aria-label={t("transactions.filter.to")}
          value={filters.to ?? ""}
          onChange={(e) => setFilter("to", e.target.value)}
        />
      </FilterField>
      <FilterField stacked={stacked} label={t("transactions.filter.account")}>
        <Select
          aria-label={t("transactions.filter.account")}
          value={filters.account ?? ""}
          onChange={(e) =>
            setFilter("account", e.target.value ? Number(e.target.value) : "")
          }
        >
          <option value="">{t("transactions.filter.allAccounts")}</option>
          {(accounts.data ?? []).map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      </FilterField>
      <FilterField stacked={stacked} label={t("transactions.filter.category")}>
        <Select
          aria-label={t("transactions.filter.category")}
          value={filters.category ?? ""}
          onChange={(e) =>
            setFilter("category", e.target.value ? Number(e.target.value) : "")
          }
        >
          <option value="">{t("transactions.filter.allCategories")}</option>
          {categoryOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </FilterField>
      <FilterField stacked={stacked} label={t("transactions.filter.currency")}>
        <Select
          aria-label={t("transactions.filter.currency")}
          value={filters.currency ?? ""}
          onChange={(e) => setFilter("currency", e.target.value)}
        >
          <option value="">{t("transactions.filter.anyCurrency")}</option>
          <option value="USD">USD</option>
          <option value="BRL">BRL</option>
        </Select>
      </FilterField>
      <FilterField stacked={stacked} label={t("transactions.filter.nature")}>
        <Select
          aria-label={t("transactions.filter.nature")}
          value={filters.nature ?? ""}
          onChange={(e) => setFilter("nature", e.target.value)}
        >
          <option value="">{t("transactions.filter.anyNature")}</option>
          {NATURES.map((n) => (
            <option key={n} value={n}>
              {t(`common.nature.${n}`)}
            </option>
          ))}
        </Select>
      </FilterField>
      <FilterField stacked={stacked} label={t("transactions.filter.search")}>
        <Input
          type="search"
          aria-label={t("transactions.filter.search")}
          placeholder={stacked ? undefined : t("transactions.filter.search")}
          value={filters.q ?? ""}
          onChange={(e) => setFilter("q", e.target.value)}
        />
      </FilterField>
      {activeFilterCount > 0 && (
        <GhostButton
          type="button"
          onClick={() => {
            setFilters({ ...emptyFilters, page_size: filters.page_size });
            setRowSelection({});
          }}
        >
          {t("transactions.ledger.clearFilters")}
        </GhostButton>
      )}
    </FilterGrid>
  );

  const filtersBlock = isPhone ? (
    <Stack $gap="sm">
      <FilterToggle
        type="button"
        aria-expanded={filtersOpen}
        aria-controls={filtersId}
        onClick={() => setFiltersOpen((o) => !o)}
      >
        <FunnelSimple size={16} aria-hidden />
        {t("transactions.ledger.filters")}
        {activeFilterCount > 0 && (
          <FilterCount>
            {t("transactions.ledger.activeFilters", { count: activeFilterCount })}
          </FilterCount>
        )}
        <Caret size={14} $open={filtersOpen} aria-hidden />
      </FilterToggle>
      {filtersOpen && filterFields}
    </Stack>
  ) : (
    filterFields
  );

  const ruleBlock = rulePrompt && (
    <RulePrompt>
      <Muted as="span">
        {t("transactions.rulePrompt", {
          merchant: rulePrompt.merchantRaw,
          category:
            categoriesById.get(rulePrompt.categoryId)?.name ??
            t("transactions.ruleThis"),
        })}
      </Muted>
      <Row $gap="sm">
        <Button
          type="button"
          disabled={saveRule.isPending}
          onClick={createRuleFromPrompt}
        >
          {t("transactions.createRule")}
        </Button>
        <GhostButton type="button" onClick={() => setRulePrompt(null)}>
          {t("transactions.notNow")}
        </GhostButton>
      </Row>
    </RulePrompt>
  );

  const toolbar = (
    <Bar>
      <Row $gap="sm">
        {!isPhone && selectedIds.length > 0 && !meta.demo_mode && (
          <>
            <Muted as="span">{t("transactions.selected", { count: selectedIds.length })}</Muted>
            <InlineSelect
              value={bulkCategory}
              onChange={(e) => setBulkCategory(e.target.value)}
            >
              <option value="">{t("transactions.setCategory")}</option>
              <option value="none">{t("common.uncategorized")}</option>
              {categoryOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </InlineSelect>
            <Button
              type="button"
              disabled={!bulkCategory || bulk.isPending}
              onClick={async () => {
                await bulk.mutateAsync({
                  transaction_ids: selectedIds,
                  category_id:
                    bulkCategory === "none" ? null : Number(bulkCategory),
                });
                setRowSelection({});
                setBulkCategory("");
              }}
            >
              {t("transactions.apply")}
            </Button>
          </>
        )}
      </Row>
      <GhostButton type="button" onClick={exportCsv}>
        <DownloadSimple size={16} />
        {t("transactions.exportCsv")}
      </GhostButton>
    </Bar>
  );

  const list = isPhone ? (
    <TxCards
      rows={rows}
      accountName={accountName}
      categoriesById={categoriesById}
      canAddToPot={canAddToPot}
      readOnly={meta.demo_mode}
      potPending={update.isPending}
      onOpen={openEdit}
      onTogglePot={(tx) =>
        update.mutate({ id: tx.id, adds_to_pot: !tx.adds_to_pot })
      }
    />
  ) : (
    <TableScroll>
      <Table>
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header) => {
                const HeaderCell = rightAlign.has(header.column.id)
                  ? RightTh
                  : Th;
                return (
                  <HeaderCell key={header.id}>
                    {flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
                  </HeaderCell>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id}>
              {row.getVisibleCells().map((cell) => {
                const Cell = rightAlign.has(cell.column.id) ? RightTd : Td;
                return (
                  <Cell key={cell.id}>
                    {flexRender(
                      cell.column.columnDef.cell,
                      cell.getContext(),
                    )}
                  </Cell>
                );
              })}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <Td colSpan={visibleColumns}>
                <Muted as="span">{t("transactions.empty")}</Muted>
              </Td>
            </tr>
          )}
        </tbody>
      </Table>
    </TableScroll>
  );

  const pagination = (
    <Bar>
      <Muted as="span">
        {t("transactions.total", { count: total })}
      </Muted>
      <Row $gap="sm">
        <GhostButton
          type="button"
          disabled={pageNum <= 1}
          onClick={() =>
            setFilters((f) => ({ ...f, page: (f.page ?? 1) - 1 }))
          }
        >
          {t("transactions.previous")}
        </GhostButton>
        <Num as="span">
          {pageNum} / {pageCount}
        </Num>
        <GhostButton
          type="button"
          disabled={pageNum >= pageCount}
          onClick={() =>
            setFilters((f) => ({ ...f, page: (f.page ?? 1) + 1 }))
          }
        >
          {t("transactions.next")}
        </GhostButton>
      </Row>
    </Bar>
  );

  const editPanel = (variant: "card" | "side") =>
    editing && (
      <EditTransactionPanel
        key={editing.id}
        txn={editing}
        categories={categoryOptions}
        onClose={() => setEditing(null)}
        variant={variant}
      />
    );

  if (isPhone) {
    return (
      <Stack $gap="md">
        {ruleBlock}
        {filtersBlock}
        {toolbar}
        {list}
        {pagination}
        <Sheet
          open={editing !== null}
          onClose={() => setEditing(null)}
          title={
            editing ? t("transactions.edit.heading", { id: editing.id }) : ""
          }
        >
          {editing && (
            <EditTransactionPanel
              key={editing.id}
              txn={editing}
              categories={categoryOptions}
              onClose={() => setEditing(null)}
              variant="sheet"
            />
          )}
        </Sheet>
      </Stack>
    );
  }

  if (isXl) {
    const showSide = isXxl || editing !== null;
    return (
      <WideGrid $side={showSide} $xxl={isXxl}>
        <FilterColumn aria-label={t("transactions.ledger.filters")}>
          {filtersBlock}
        </FilterColumn>
        <Stack $gap="md">
          {ruleBlock}
          {toolbar}
          {list}
          {pagination}
        </Stack>
        {showSide && (
          <SideColumn>
            {editing ? (
              editPanel("side")
            ) : (
              <SideHint>{t("transactions.ledger.pickToEdit")}</SideHint>
            )}
          </SideColumn>
        )}
      </WideGrid>
    );
  }

  return (
    <Stack $gap="lg">
      <div ref={editRef}>{editPanel("card")}</div>
      {ruleBlock}
      {filtersBlock}
      {toolbar}
      {list}
      {pagination}
    </Stack>
  );
}

/**
 * Lançamentos: one page for every money movement, split into URL-driven
 * tabs (`?tab=all|income|transfers|people|review`). Header actions jump to
 * `?tab=review&import=1` and `?tab=transfers&new=transfer`.
 */
export function Transactions() {
  const t = useT();
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const tab = parseLedgerTab(params.get("tab"));
  const review = useTransactions({ needs_review: true, page_size: 1 });

  function select(next: LedgerTab) {
    if (next === tab) return;
    setParams(next === "all" ? {} : { tab: next }, { replace: true });
  }

  return (
    <Stack $gap="lg">
      <Header>
        <PageTitle>{t("transactions.title")}</PageTitle>
        <Row $gap="sm">
          <GhostButton
            as={Link}
            to={ledgerPath("review", { import: "1" })}
            data-tour="import"
          >
            <UploadSimple size={16} aria-hidden />
            {t("transactions.ledger.importStatement")}
          </GhostButton>
          {!meta.demo_mode && (
            <GhostButton
              as={Link}
              to={ledgerPath("transfers", { new: "transfer" })}
            >
              <ArrowsLeftRight size={16} aria-hidden />
              {t("transactions.ledger.newTransfer")}
            </GhostButton>
          )}
        </Row>
      </Header>

      <LedgerTabs
        active={tab}
        onSelect={select}
        reviewCount={review.data?.total}
      />

      <div
        role="tabpanel"
        id={panelId(tab)}
        aria-labelledby={tabId(tab)}
        tabIndex={0}
      >
        {tab === "all" && <AllTransactionsView />}
        {tab === "income" && <IncomeView />}
        {tab === "transfers" && <TransfersView />}
        {tab === "people" && (
          <Stack $gap="lg">
            <PeopleBalances />
            <Row $gap="sm">
              <Muted as="span">{t("transactions.ledger.peopleHint")}</Muted>
              <GhostButton as={Link} to={settingsPath("people")}>
                <UsersThree size={16} aria-hidden />
                {t("transactions.ledger.managePeople")}
              </GhostButton>
            </Row>
          </Stack>
        )}
        {tab === "review" && (
          <Stack $gap="xl">
            <ImportView collapsible />
            <ReviewQueue />
          </Stack>
        )}
      </div>
    </Stack>
  );
}
