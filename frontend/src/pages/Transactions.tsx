import {
  ArrowsLeftRight,
  CaretDown,
  DownloadSimple,
  FunnelSimple,
  MagnifyingGlass,
  PencilSimple,
  TrashSimple,
  UploadSimple,
  UsersThree,
  Warning,
  X,
} from "@phosphor-icons/react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type RowSelectionState,
} from "@tanstack/react-table";
import { Fragment, useCallback, useId, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import styled, { useTheme } from "styled-components";

import { DecimalInput } from "../components/DecimalInput";
import {
  Actions,
  Check,
  FormFoot,
  FormHead,
  IconButton,
  Primary,
  Secondary,
} from "../components/listing";
import { PotToggle } from "../components/plan/PotToggle";
import { ReviewQueue } from "../components/ReviewQueue";
import { Sheet } from "../components/Sheet";
import { SplitEditor, SplitLink, type Split } from "../components/SplitEditor";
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
import { formatDayHeading, formatMoney, getBaseCurrency } from "../lib/format";
import { useMeta } from "../lib/meta";
import {
  filtersToParams,
  suggestRule,
  useAccounts,
  useBulkCategorize,
  useCanAddToPot,
  useCategories,
  useDeleteTransaction,
  usePeople,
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
import { FlowTag } from "../components/FlowTag";
import { TxCards } from "./ledger/TxCards";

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
/** ≥1440: the list, plus the edit panel on the right while editing. */
const WideGrid = styled.div<{ $side: boolean }>`
  display: grid;
  gap: ${({ theme }) => theme.space.xl};
  align-items: start;
  grid-template-columns: ${({ $side }) =>
    $side ? "minmax(0, 1fr) 23.75rem" : "minmax(0, 1fr)"};
`;

/* Filters above the list: search first, the rest compact. */
const SearchBox = styled.label`
  position: relative;
  display: flex;
  align-items: center;

  svg {
    position: absolute;
    left: ${({ theme }) => theme.space.md};
    color: ${({ theme }) => theme.color.textMuted};
    pointer-events: none;
  }

  input {
    padding-left: 2.25rem;
  }
`;

const CompactSelect = styled(Select)``;

/* Sizes apply only in the horizontal bar; on a phone they stack full width. */
const FilterBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};

  > ${SearchBox} {
    flex: 1 1 16rem;
  }

  > ${CompactSelect} {
    width: auto;
    flex: 0 1 12rem;
  }
`;

const MoreFilters = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: ${({ theme }) => theme.space.sm};
  width: 100%;
`;

const MiniField = styled.label`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xxs};
  flex: 1 1 9rem;
  max-width: 14rem;
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme }) => theme.color.textMuted};
`;

const Spacer = styled.span`
  flex: 1 0 0;
`;

/* One heading row per day. */
const DayRow = styled.tr`
  td {
    padding: ${({ theme }) => `${theme.space.lg} ${theme.space.md} ${theme.space.xs}`};
    border-bottom: 1px solid ${({ theme }) => theme.color.borderSoft};
    font-size: ${({ theme }) => theme.fontSize.xs};
    font-weight: ${({ theme }) => theme.fontWeight.semibold};
    color: ${({ theme }) => theme.color.textMuted};
  }
`;

/* Shown while rows are ticked: what to do with all of them, in one line. */
const SelectionBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.sm};
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surfaceRaised};

  select {
    width: auto;
    min-width: 12rem;
    min-height: 2.5rem;
    font-size: ${({ theme }) => theme.fontSize.sm};
  }

  button {
    min-height: 2.5rem;
  }
`;

/* The ledger table: a narrow checkbox column, the rest share the width. */
const LedgerTable = styled(Table)`
  th:first-child,
  td:first-child {
    width: 2.5rem;
  }
`;

const TxRow = styled.tr<{ $picked: boolean }>`
  td {
    background: ${({ theme, $picked }) =>
      $picked ? theme.color.surfaceRaised : "transparent"};
  }

  &:hover td {
    background: ${({ theme }) => theme.color.surface};
  }
`;

/* Category: reads as coloured text, shows it's a control on hover/focus. */
const CategoryCell = styled.span<{ $nature?: keyof Theme["nature"] }>`
  position: relative;
  display: inline-flex;
  align-items: center;

  &::before {
    content: "";
    position: absolute;
    left: ${({ theme }) => theme.space.sm};
    width: 0.5rem;
    height: 0.5rem;
    border-radius: ${({ theme }) => theme.radius.pill};
    background: ${({ theme, $nature }) =>
      $nature ? theme.nature[$nature] : theme.color.warning};
    pointer-events: none;
  }
`;

const CategorySelect = styled.select<{ $nature?: keyof Theme["nature"] }>`
  appearance: none;
  max-width: 13rem;
  padding: ${({ theme }) => `${theme.space.xs} ${theme.space.sm}`};
  padding-left: 1.5rem;
  border: 1px solid transparent;
  border-radius: ${({ theme }) => theme.radius.md};
  background: transparent;
  color: ${({ theme, $nature }) =>
    $nature ? theme.nature[$nature] : theme.color.warning};
  font: inherit;
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  text-overflow: ellipsis;
  cursor: pointer;

  &:hover,
  &:focus {
    border-color: ${({ theme }) => theme.color.border};
    background: ${({ theme }) => theme.color.bg};
  }
`;

const TransferTag = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  padding-left: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
`;

const SideColumn = styled.aside`
  position: sticky;
  top: ${({ theme }) => theme.space.lg};
`;

const Bar = styled(Row)`
  justify-content: space-between;
`;

const InlineSelect = styled(Select)`
  padding: ${({ theme }) => `${theme.space.xxs} ${theme.space.xs}`};
  font-size: ${({ theme }) => theme.fontSize.xs};
  max-width: 11rem;
`;

const Amount = styled(Num)<{ $in: boolean }>`
  color: ${({ theme, $in }) => ($in ? theme.color.inflow : theme.color.text)};
`;

const ReviewBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xxs};
  margin-left: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme }) => theme.color.warning};
  vertical-align: middle;
`;

const RightTh = styled(Th)`
  text-align: right;
`;

const RightTd = styled(Td)`
  text-align: right;
`;

const NATURES = [
  "essential",
  "discretionary",
  "setup",
  "fee",
  "income",
] as const;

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

const EditFoot = styled(FormFoot)`
  p {
    flex: 1 1 8rem;
  }
`;

const DeleteButton = styled(GhostButton)`
  margin-left: auto;
  color: ${({ theme }) => theme.color.danger};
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
  const people = usePeople();
  const update = useUpdateTransaction();
  const del = useDeleteTransaction();
  const t = useT();
  const [error, setError] = useState<UiError>(null);
  // The slices other people owe me. What I owe a card's owner is left alone.
  const [split, setSplit] = useState<Split>(() =>
    Object.fromEntries(
      txn.shares
        .filter((s) => !s.i_owe)
        .map((s) => [
          s.person_id,
          { amount: s.share_amount_usd, settled: s.settled },
        ]),
    ),
  );
  const [splitOpen, setSplitOpen] = useState(
    txn.shares.some((s) => !s.i_owe),
  );
  const [splitDirty, setSplitDirty] = useState(false);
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
        ...(splitDirty && form.kind === "expense"
          ? {
              shares: [
                ...txn.shares
                  .filter((s) => s.i_owe)
                  .map((s) => ({
                    person_id: s.person_id,
                    share_amount_usd: s.share_amount_usd,
                    i_owe: true,
                    settled: s.settled,
                  })),
                ...Object.entries(split)
                  .filter(([, v]) => Number.parseFloat(v.amount || "0") > 0)
                  .map(([id, v]) => ({
                    person_id: Number(id),
                    share_amount_usd: v.amount,
                    settled: v.settled,
                  })),
              ],
            }
          : {}),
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
        {variant !== "sheet" && (
          <FormHead>
            <h3>{t("transactions.edit.heading")}</h3>
            <IconButton
              type="button"
              aria-label={t("common.close")}
              onClick={onClose}
            >
              <X size={18} />
            </IconButton>
          </FormHead>
        )}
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
          <Field style={{ gridColumn: "1 / -1" }}>
            <FieldLabel>{t("transactions.edit.note")}</FieldLabel>
            <Input
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </Field>
        </EditGrid>
        {form.kind === "expense" &&
          (splitOpen ? (
            <SplitEditor
              total={Number.parseFloat(txn.amount_usd) || 0}
              people={people.data ?? []}
              value={split}
              onChange={(next) => {
                setSplit(next);
                setSplitDirty(true);
              }}
            />
          ) : (
            <SplitLink type="button" onClick={() => setSplitOpen(true)}>
              {t("transactions.split.open")}
            </SplitLink>
          ))}
        {error != null && <ErrorText>{errorText(error)}</ErrorText>}
        <EditFoot>
          <Button type="submit" disabled={update.isPending}>
            {t("transactions.edit.save")}
          </Button>
          <p>{t("transactions.edit.hint")}</p>
          <DeleteButton
            type="button"
            onClick={remove}
            disabled={del.isPending}
          >
            <TrashSimple size={16} /> {t("common.delete")}
          </DeleteButton>
        </EditFoot>
      </Stack>
  );

  if (variant === "sheet") return <SheetForm onSubmit={save}>{body}</SheetForm>;
  return (
    <EditCard
      as="form"
      onSubmit={save}
      $side={variant === "side"}
      aria-label={t("transactions.edit.heading")}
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
  const [moreOpen, setMoreOpen] = useState(false);
  const filtersId = useId();
  const editRef = useRef<HTMLDivElement>(null);

  function openEdit(tx: Transaction) {
    setEditing(tx);
    // Above the list (1024–1440): bring the form into view.
    if (!isPhone && !isXl)
      requestAnimationFrame(() => revealElement(editRef.current));
  }

  const activeFilterCount = FILTER_KEYS.filter(
    (k) => filters[k] !== undefined && filters[k] !== "",
  ).length;

  const columns = useMemo(
    () => [
      column.display({
        id: "select",
        header: ({ table }) => (
          <Check
            type="checkbox"
            aria-label={t("transactions.col.selectPage")}
            checked={table.getIsAllRowsSelected()}
            onChange={table.getToggleAllRowsSelectedHandler()}
          />
        ),
        cell: ({ row }) => (
          <Check
            type="checkbox"
            aria-label={t("transactions.col.selectRow", {
              id: row.original.id,
            })}
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
          />
        ),
      }),
      column.display({
        id: "merchant",
        header: () => t("transactions.col.merchant"),
        cell: ({ row }) => {
          const tx = row.original;
          return (
            <>
              <Primary>
                {tx.merchant_clean || tx.merchant_raw || tx.description || "—"}
                {tx.needs_review && (
                  <ReviewBadge>
                    <Warning size={12} weight="fill" />{" "}
                    {t("transactions.review")}
                  </ReviewBadge>
                )}
              </Primary>
              <Secondary>{accountName.get(tx.account_id) ?? ""}</Secondary>
            </>
          );
        },
      }),
      column.accessor("category_id", {
        header: () => t("transactions.col.category"),
        cell: ({ row }) => {
          const tx = row.original;
          if (tx.kind === "transfer") {
            return (
              <TransferTag title={t("transactions.transferHint")}>
                <ArrowsLeftRight size={14} aria-hidden />{" "}
                {t("transactions.transfer")}
              </TransferTag>
            );
          }
          const category = tx.category_id
            ? categoriesById.get(tx.category_id)
            : undefined;
          return (
            <CategoryCell $nature={category?.nature}>
              <CategorySelect
                value={tx.category_id ?? ""}
                $nature={category?.nature}
                aria-label={t("transactions.col.category")}
                disabled={meta.demo_mode}
                onChange={(e) =>
                  categorize(tx, e.target.value ? Number(e.target.value) : null)
                }
              >
                <option value="">{t("common.uncategorized")}</option>
                {categoryOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </CategorySelect>
            </CategoryCell>
          );
        },
      }),
      column.display({
        id: "split",
        header: () => t("transactions.ledger.split"),
        cell: ({ row }) =>
          row.original.shares.length > 0 ? (
            <Badge>
              <UsersThree size={12} aria-hidden />{" "}
              {t("transactions.ledger.split")}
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
            <>
              <Amount $in={tx.direction === "in"}>
                {tx.direction === "in" ? "+" : "−"}
                {formatMoney(tx.amount, tx.currency)}
              </Amount>{" "}
              {tx.kind !== "transfer" && <FlowTag direction={tx.direction} />}
              {tx.currency !== getBaseCurrency() && (
                <Secondary
                  title={t("transactions.col.inBase", {
                    currency: getBaseCurrency(),
                  })}
                >
                  {formatMoney(tx.amount_usd)}
                </Secondary>
              )}
            </>
          );
        },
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
          if (tx.kind === "transfer" && tx.transfer_group_id) return null;
          const edit = (
            <IconButton
              type="button"
              aria-label={t("transactions.editRow", { id: tx.id })}
              onClick={() => openEdit(tx)}
            >
              <PencilSimple size={18} />
            </IconButton>
          );
          if (tx.kind !== "income" || !canAddToPot)
            return <Actions>{edit}</Actions>;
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

  const rightAlign = new Set(["amount"]);

  const clearFilters = () => {
    setFilters({ ...emptyFilters, page_size: filters.page_size });
    setRowSelection({});
  };
  // From/to, currency and nature live behind "More filters".
  const moreActive = (["from", "to", "currency", "nature"] as const).some(
    (k) => filters[k] !== undefined && filters[k] !== "",
  );
  const showMore = moreOpen || moreActive;

  const search = (
    <SearchBox>
      <MagnifyingGlass size={16} aria-hidden />
      <Input
        type="search"
        aria-label={t("transactions.filter.search")}
        placeholder={t("transactions.filter.search")}
        value={filters.q ?? ""}
        onChange={(e) => setFilter("q", e.target.value)}
      />
    </SearchBox>
  );

  const accountSelect = (
    <CompactSelect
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
    </CompactSelect>
  );

  const categorySelect = (
    <CompactSelect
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
    </CompactSelect>
  );

  const moreFields = (
    <MoreFilters id={filtersId}>
      <MiniField>
        {t("transactions.filter.from")}
        <Input
          type="date"
          value={filters.from ?? ""}
          onChange={(e) => setFilter("from", e.target.value)}
        />
      </MiniField>
      <MiniField>
        {t("transactions.filter.to")}
        <Input
          type="date"
          value={filters.to ?? ""}
          onChange={(e) => setFilter("to", e.target.value)}
        />
      </MiniField>
      <MiniField>
        {t("transactions.filter.currency")}
        <Select
          value={filters.currency ?? ""}
          onChange={(e) => setFilter("currency", e.target.value)}
        >
          <option value="">{t("transactions.filter.anyCurrency")}</option>
          <option value="USD">USD</option>
          <option value="BRL">BRL</option>
        </Select>
      </MiniField>
      <MiniField>
        {t("transactions.filter.nature")}
        <Select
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
      </MiniField>
    </MoreFilters>
  );

  const clearButton = activeFilterCount > 0 && (
    <GhostButton type="button" onClick={clearFilters}>
      <X size={16} aria-hidden /> {t("transactions.ledger.clearFilters")}
    </GhostButton>
  );

  const exportButton = (
    <GhostButton type="button" onClick={exportCsv}>
      <DownloadSimple size={16} aria-hidden />
      {t("transactions.exportCsv")}
    </GhostButton>
  );

  const filtersBlock = isPhone ? (
    <Stack $gap="sm">
      {search}
      <Row $gap="sm">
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
              {t("transactions.ledger.activeFilters", {
                count: activeFilterCount,
              })}
            </FilterCount>
          )}
          <Caret size={14} $open={filtersOpen} aria-hidden />
        </FilterToggle>
        <Spacer />
        {exportButton}
      </Row>
      {filtersOpen && (
        <Stack $gap="sm">
          {accountSelect}
          {categorySelect}
          {moreFields}
          {clearButton}
        </Stack>
      )}
    </Stack>
  ) : (
    <FilterBar>
      {search}
      {accountSelect}
      {categorySelect}
      <GhostButton
        type="button"
        aria-expanded={showMore}
        aria-controls={filtersId}
        onClick={() => setMoreOpen((o) => !o)}
      >
        <FunnelSimple size={16} aria-hidden />
        {t("transactions.ledger.moreFilters")}
        <Caret size={14} $open={showMore} aria-hidden />
      </GhostButton>
      {clearButton}
      <Spacer />
      {exportButton}
      {showMore && moreFields}
    </FilterBar>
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

  const toolbar = !isPhone && selectedIds.length > 0 && !meta.demo_mode && (
    <SelectionBar>
      <strong>
        {t("transactions.selected", { count: selectedIds.length })}
      </strong>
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
            category_id: bulkCategory === "none" ? null : Number(bulkCategory),
          });
          setRowSelection({});
          setBulkCategory("");
        }}
      >
        {t("transactions.apply")}
      </Button>
      <GhostButton type="button" onClick={() => setRowSelection({})}>
        {t("common.cancel")}
      </GhostButton>
    </SelectionBar>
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
      <LedgerTable>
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
          {table.getRowModel().rows.map((row, i, all) => {
            const day = row.original.date.slice(0, 10);
            const newDay =
              i === 0 || all[i - 1].original.date.slice(0, 10) !== day;
            return (
              <Fragment key={row.id}>
                {newDay && (
                  <DayRow>
                    <td colSpan={visibleColumns}>{formatDayHeading(day)}</td>
                  </DayRow>
                )}
                <TxRow $picked={editing?.id === row.original.id}>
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
                </TxRow>
              </Fragment>
            );
          })}
          {rows.length === 0 && (
            <tr>
              <Td colSpan={visibleColumns}>
                <Muted as="span">{t("transactions.empty")}</Muted>
              </Td>
            </tr>
          )}
        </tbody>
      </LedgerTable>
    </TableScroll>
  );

  const pagination = (
    <Bar>
      <Muted as="span">{t("transactions.total", { count: total })}</Muted>
      <Row $gap="sm">
        <GhostButton
          type="button"
          disabled={pageNum <= 1}
          onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) - 1 }))}
        >
          {t("transactions.previous")}
        </GhostButton>
        <Num as="span">
          {pageNum} / {pageCount}
        </Num>
        <GhostButton
          type="button"
          disabled={pageNum >= pageCount}
          onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) + 1 }))}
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
            editing ? t("transactions.edit.heading") : ""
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
    const showSide = editing !== null;
    return (
      <Stack $gap="md">
        {filtersBlock}
        <WideGrid $side={showSide}>
          <Stack $gap="md">
            {ruleBlock}
            {toolbar}
            {list}
            {pagination}
          </Stack>
          {showSide && <SideColumn>{editPanel("side")}</SideColumn>}
        </WideGrid>
      </Stack>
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
            <PeopleBalances
              action={
                <GhostButton
                  as={Link}
                  to={settingsPath("people")}
                  title={t("transactions.ledger.peopleHint")}
                >
                  <UsersThree size={16} aria-hidden />
                  {t("transactions.ledger.managePeople")}
                </GhostButton>
              }
            />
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
