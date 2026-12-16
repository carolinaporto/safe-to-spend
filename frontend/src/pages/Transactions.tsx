import {
  ArrowsLeftRight,
  DownloadSimple,
  PencilSimple,
  TrashSimple,
  Warning,
} from "@phosphor-icons/react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type RowSelectionState,
} from "@tanstack/react-table";
import { useCallback, useMemo, useState } from "react";
import styled from "styled-components";

import { DecimalInput } from "../components/DecimalInput";
import { PotToggle } from "../components/plan/PotToggle";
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
import { errorMessage } from "../i18n/errors";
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

const Filters = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr));
  gap: ${({ theme }) => theme.space.sm};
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

const EditCard = styled(Card)`
  border-left: 3px solid ${({ theme }) => theme.color.primary};
`;

const EditGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr));
  gap: ${({ theme }) => theme.space.md};
`;

const MANUAL_KINDS = ["expense", "income", "adjustment"] as const;

function EditTransactionPanel({
  txn,
  categories,
  onClose,
}: {
  txn: Transaction;
  categories: Category[];
  onClose: () => void;
}) {
  const accounts = useAccounts();
  const update = useUpdateTransaction();
  const del = useDeleteTransaction();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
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
        direction: form.kind === "adjustment" ? form.direction : undefined,
        amount: form.amount,
        category_id: form.category_id ? Number(form.category_id) : null,
        merchant_clean: form.merchant_clean || null,
        description: form.description,
        notes: form.notes,
      });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function remove() {
    if (!window.confirm(t("transactions.edit.confirmDelete"))) return;
    setError(null);
    try {
      await del.mutateAsync(txn.id);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <EditCard as="form" onSubmit={save}>
      <Stack $gap="md">
        <Row $gap="sm">
          <strong>{t("transactions.edit.heading", { id: txn.id })}</strong>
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
              {MANUAL_KINDS.map((k) => (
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
        {error && <ErrorText>{error}</ErrorText>}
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
    </EditCard>
  );
}

export function Transactions() {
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
        header: getBaseCurrency(),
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
          if (tx.kind === "transfer") {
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
              onClick={() => setEditing(tx)}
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
    ],
  );

  const rows = page.data?.items ?? [];

  const table = useReactTable({
    data: rows,
    columns,
    state: { rowSelection },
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

  const rightAlign = new Set(["amount", "amount_usd"]);

  return (
    <Stack $gap="lg">
      <PageTitle>{t("transactions.title")}</PageTitle>

      {editing && (
        <EditTransactionPanel
          key={editing.id}
          txn={editing}
          categories={categoryOptions}
          onClose={() => setEditing(null)}
        />
      )}

      {rulePrompt && (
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
      )}

      <Filters>
        <Input
          type="date"
          aria-label={t("transactions.filter.from")}
          value={filters.from ?? ""}
          onChange={(e) => setFilter("from", e.target.value)}
        />
        <Input
          type="date"
          aria-label={t("transactions.filter.to")}
          value={filters.to ?? ""}
          onChange={(e) => setFilter("to", e.target.value)}
        />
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
        <Select
          aria-label={t("transactions.filter.currency")}
          value={filters.currency ?? ""}
          onChange={(e) => setFilter("currency", e.target.value)}
        >
          <option value="">{t("transactions.filter.anyCurrency")}</option>
          <option value="USD">USD</option>
          <option value="BRL">BRL</option>
        </Select>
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
        <Input
          placeholder={t("transactions.filter.search")}
          value={filters.q ?? ""}
          onChange={(e) => setFilter("q", e.target.value)}
        />
      </Filters>

      <Bar>
        <Row $gap="sm">
          {selectedIds.length > 0 && !meta.demo_mode && (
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
                <Td colSpan={columns.length}>
                  <Muted as="span">{t("transactions.empty")}</Muted>
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </TableScroll>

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
    </Stack>
  );
}
