import {
  ArrowsClockwise,
  CaretDown,
  CheckCircle,
  UploadSimple,
  Warning,
} from "@phosphor-icons/react";
import { useId, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import styled from "styled-components";

import {
  Badge,
  Button,
  Card,
  CardTitle,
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
import { ReviewQueue } from "../components/ReviewQueue";
import { useT, type TKey } from "../i18n";
import { errorText, type UiError } from "../i18n/errors";
import { formatDate, formatMoney, getBaseCurrency } from "../lib/format";
import {
  useAccounts,
  useCategories,
  useConnections,
  useImportCommit,
  useImportPreview,
  useWiseCommit,
  useWisePreview,
} from "../lib/queries";
import { settingsPath } from "../lib/routes";
import type { ImportRowStatus, PreviewRow, WisePreview } from "../lib/types";
import { forPicking } from "../lib/categoryOrder";
import { FlowTag } from "../components/FlowTag";
import type { Theme } from "../theme";
import { revealElement, useUrlIntent } from "./ledger/focus";

const PARSERS = [
  "auto",
  "chase",
  "amex",
  "wise",
  "nubank_card",
  "nubank_account",
  "inter",
  "itau",
  "ofx",
  "generic",
];

const STATUS_TOKEN: Record<ImportRowStatus, keyof Theme["color"]> = {
  new: "success",
  duplicate: "textFaint",
  uncategorized: "warning",
  card_payment: "textMuted",
  own_transfer: "textMuted",
};

const BankNote = styled.p`
  margin: ${({ theme }) => theme.space.md} 0 0;
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
  line-height: ${({ theme }) => theme.lineHeight.normal};
`;

const Controls = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: ${({ theme }) => theme.space.md};
  align-items: end;
`;

const FileInput = styled.input`
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
`;

const StatusBadge = styled(Badge)<{ $status: ImportRowStatus }>`
  color: ${({ theme, $status }) => theme.color[STATUS_TOKEN[$status]]};
`;

const SummaryRow = styled(Row)`
  gap: ${({ theme }) => theme.space.lg};
`;

const RowCategory = styled(Select)`
  padding: ${({ theme }) => `${theme.space.xxs} ${theme.space.xs}`};
  font-size: ${({ theme }) => theme.fontSize.xs};
  max-width: 10rem;
`;

const ViewToggle = styled.div`
  display: inline-flex;
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.md};
  overflow: hidden;

  button {
    border: 0;
    background: transparent;
    color: ${({ theme }) => theme.color.textMuted};
    padding: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
    font: inherit;
    font-size: ${({ theme }) => theme.fontSize.sm};
    cursor: pointer;
  }
  button[aria-pressed="true"] {
    background: ${({ theme }) => theme.color.surfaceRaised};
    color: ${({ theme }) => theme.color.text};
    font-weight: ${({ theme }) => theme.fontWeight.bold};
  }
`;

const Toolbar = styled(Row)`
  gap: ${({ theme }) => theme.space.lg};
  flex-wrap: wrap;
  align-items: center;
`;

const CheckLabel = styled.label`
  display: inline-flex;
  gap: ${({ theme }) => theme.space.xs};
  align-items: center;
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
  cursor: pointer;
`;

const Source = styled.span<{ $tone: "rule" | "learned" | "bank" | "none" }>`
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme, $tone }) =>
    $tone === "none"
      ? theme.color.warning
      : $tone === "bank"
        ? theme.color.textMuted
        : theme.color.success};
`;

interface MerchantGroup {
  id: string;
  label: string;
  raw: string;
  keys: string[];
  count: number;
  total: number;
  currency: string;
  category: number | "" | "mixed";
  source: "rule" | "learned" | "bank" | "none";
  bankLabel: string;
  /** Every row is a transfer (a card bill payment, or money between the
   *  user's own accounts). */
  payment: boolean;
  /** Which kind of transfer, from the group's first row. */
  paymentKind: ImportRowStatus;
}

const WiseLine = styled(Row)`
  gap: ${({ theme }) => theme.space.sm};
  flex-wrap: wrap;
  align-items: center;
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
`;

const SinceInput = styled(Input)`
  width: auto;
  padding: ${({ theme }) => `${theme.space.xxs} ${theme.space.xs}`};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const ConnectLink = styled(Link)`
  color: ${({ theme }) => theme.color.primary};
`;

const SKIP_REASONS = [
  "conversion",
  "other_currency",
  "pending",
  "unreadable",
] as const;

const Done = styled(Card)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  color: ${({ theme }) => theme.color.success};
`;

const PanelHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.sm};
  flex-wrap: wrap;
`;

const Caret = styled(CaretDown)<{ $open: boolean }>`
  transform: rotate(${({ $open }) => ($open ? "180deg" : "0deg")});
  transition: transform 0.15s ease;

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

/**
 * CSV statement upload + preview + commit, without a page title.
 * With `collapsible` (Lançamentos → Para revisar) the upload panel starts
 * closed; `?import=1` opens it, scrolls to it and focuses the file input.
 */
export function ImportView({ collapsible = false }: { collapsible?: boolean }) {
  const accounts = useAccounts();
  const categories = useCategories();
  const preview = useImportPreview();
  const commit = useImportCommit();
  const connections = useConnections();
  const wisePreview = useWisePreview();
  const wiseCommit = useWiseCommit();
  const t = useT();

  const [accountId, setAccountId] = useState<number | "">("");
  const [parser, setParser] = useState("auto");
  const [file, setFile] = useState<File | null>(null);
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [view, setView] = useState<"grouped" | "rows">("grouped");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [error, setError] = useState<UiError>(null);
  // Where the preview came from: a file, or Wise's API.
  const [mode, setMode] = useState<"file" | "wise">("file");
  const [result, setResult] = useState<string | null>(null);
  const [params] = useSearchParams();
  const [open, setOpen] = useState(
    () => !collapsible || params.get("import") === "1",
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const panelId = useId();

  useUrlIntent("import", "1", () => {
    if (!open) {
      setOpen(true);
      return false; // wait for the panel to render
    }
    if (!fileRef.current) return false;
    revealElement(panelRef.current);
    fileRef.current.focus({ preventScroll: true });
    return true;
  });

  const wiseConnected = (connections.data?.connections ?? []).some(
    (c) => c.provider === "wise",
  );
  const data = mode === "wise" ? wisePreview.data : preview.data;
  const rows = data?.rows ?? [];
  const activeCategories = forPicking(
    (categories.data ?? []).filter((c) => !c.is_archived),
  );

  const importable = useMemo(
    () =>
      rows.filter((r) => r.status !== "duplicate" && !skip.has(r.key)).length,
    [rows, skip],
  );

  function reset() {
    preview.reset();
    wisePreview.reset();
    setOverrides({});
    setSkip(new Set());
    setResult(null);
  }

  async function runWisePreview(since?: string) {
    setError(null);
    setResult(null);
    if (!accountId) return;
    setMode("wise");
    preview.reset();
    try {
      await wisePreview.mutateAsync({ accountId, since });
      setOverrides({});
      setSkip(new Set());
    } catch (err) {
      setError(err);
    }
  }

  async function runPreview() {
    setError(null);
    setResult(null);
    if (!accountId || !file) return;
    setMode("file");
    wisePreview.reset();
    try {
      await preview.mutateAsync({
        accountId,
        parser: parser === "auto" ? "" : parser,
        file,
      });
      setOverrides({});
      setSkip(new Set());
    } catch (err) {
      setError(err);
    }
  }

  async function runCommit() {
    setError(null);
    if (!accountId) return;
    const fromWise = mode === "wise" ? wisePreview.data : undefined;
    if (!fromWise && !file) return;
    try {
      const res = fromWise
        ? await wiseCommit.mutateAsync({
            accountId,
            since: fromWise.since,
            until: fromWise.until,
            overrides,
            skip: [...skip],
          })
        : await commit.mutateAsync({
            accountId,
            parser: parser === "auto" ? "" : parser,
            file: file!,
            overrides,
            skip: [...skip],
          });
      setResult(
        t("importer.result", {
          imported: res.imported_count,
          count: res.duplicate_count,
        }),
      );
      reset();
      setFile(null);
    } catch (err) {
      setError(err);
    }
  }

  // One choice also fills the file's other rows of the same merchant that
  // are still empty, so a repeated merchant is picked once.
  function pickCategory(row: PreviewRow, categoryId: number | null) {
    setOverrides((o) => {
      const next = { ...o, [row.key]: categoryId };
      if (categoryId === null || !row.merchant_key) return next;
      for (const other of data?.rows ?? []) {
        if (
          other.key !== row.key &&
          other.status !== "duplicate" &&
          other.merchant_key === row.merchant_key &&
          other.category_id === null &&
          o[other.key] === undefined
        ) {
          next[other.key] = categoryId;
        }
      }
      return next;
    });
  }

  /** A transfer (bill payment, money between own accounts) stays one until
   *  a category is picked for it. */
  function isPayment(r: PreviewRow): boolean {
    return (
      (r.status === "card_payment" || r.status === "own_transfer") &&
      (overrides[r.key] ?? null) === null
    );
  }

  function transferOption(status: ImportRowStatus): string {
    return status === "own_transfer"
      ? t("importer.ownTransferOption")
      : t("importer.paymentOption");
  }

  function categoryFor(r: PreviewRow): number | "" {
    const o = overrides[r.key];
    if (o !== undefined) return o ?? "";
    return r.category_id ?? "";
  }

  const showBody = open || !collapsible;
  const learnedCount = rows.filter(
    (r) => r.category_source === "learned" && r.status !== "duplicate",
  ).length;

  const live = rows.filter((r) => r.status !== "duplicate");
  const filledCount = live.filter(
    (r) => categoryFor(r) !== "" || isPayment(r),
  ).length;

  // One line per merchant, most frequent first: a few choices at the top
  // cover most of a long statement.
  const groups = useMemo<MerchantGroup[]>(() => {
    const byId = new Map<string, MerchantGroup>();
    for (const r of rows) {
      if (r.status === "duplicate") continue;
      const id = r.merchant_key || `raw:${r.merchant_raw}`;
      let g = byId.get(id);
      if (!g) {
        g = {
          id,
          label: r.merchant_clean || r.merchant_raw || "—",
          raw: r.merchant_raw,
          keys: [],
          count: 0,
          total: 0,
          currency: r.currency,
          category: "",
          source: "none",
          bankLabel: r.bank_category,
          payment: true,
          paymentKind: r.status,
        };
        byId.set(id, g);
      }
      const o = overrides[r.key];
      const cat: number | "" = o !== undefined ? (o ?? "") : (r.category_id ?? "");
      g.category = g.count === 0 ? cat : g.category === cat ? cat : "mixed";
      if (g.count === 0) {
        g.source =
          o !== undefined ? "none" : (r.category_source ?? "none");
      }
      if (g.currency !== r.currency) g.currency = "";
      g.payment = g.payment && isPayment(r);
      g.keys.push(r.key);
      g.count += 1;
      g.total += Number(g.currency ? r.amount : r.amount_usd);
    }
    return [...byId.values()].sort(
      (a, b) => b.count - a.count || b.total - a.total,
    );
  }, [rows, overrides]);

  const shownGroups = onlyMissing
    ? groups.filter(
        (g) => !g.payment && (g.category === "" || g.category === "mixed"),
      )
    : groups;

  function pickGroup(g: MerchantGroup, categoryId: number | null) {
    setOverrides((o) => {
      const next = { ...o };
      for (const k of g.keys) next[k] = categoryId;
      return next;
    });
  }

  /** "1 conversão … · 2 em outra moeda", or "" when nothing was left out. */
  function skippedNote(skipped: WisePreview["skipped"]): string {
    return SKIP_REASONS.filter((k) => skipped[k])
      .map((k) => t(`importer.wise.skipped.${k}`, { count: skipped[k] ?? 0 }))
      .join(" · ");
  }

  function sourceText(g: MerchantGroup): string {
    if (g.payment)
      return g.paymentKind === "own_transfer"
        ? t("importer.source.ownTransfer")
        : t("importer.source.payment");
    if (g.category === "") return t("importer.source.none");
    if (g.source === "rule") return t("importer.source.rule");
    if (g.source === "learned") return t("importer.source.learned");
    if (g.source === "bank")
      return t("importer.source.bank", { label: g.bankLabel });
    return t("importer.source.you");
  }

  return (
    <Stack $gap="lg" ref={panelRef}>
      {collapsible && (
        <PanelHead>
          <CardTitle as="h2">{t("importer.uploadTitle")}</CardTitle>
          <GhostButton
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((o) => !o)}
          >
            <UploadSimple size={16} />
            {open ? t("importer.hideUpload") : t("importer.showUpload")}
            <Caret size={14} $open={open} aria-hidden />
          </GhostButton>
        </PanelHead>
      )}

      {showBody && (
        <Stack $gap="lg" id={panelId}>
          <Card>
            <Controls>
              <Field>
                <FieldLabel>{t("importer.account")}</FieldLabel>
                <Select
                  value={accountId}
                  onChange={(e) =>
                    setAccountId(e.target.value ? Number(e.target.value) : "")
                  }
                >
                  <option value="">{t("common.select")}</option>
                  {(accounts.data ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field>
                <FieldLabel>{t("importer.format")}</FieldLabel>
                <Select value={parser} onChange={(e) => setParser(e.target.value)}>
                  {PARSERS.map((p) => (
                    <option key={p} value={p}>
                      {t(`importer.parsers.${p}` as TKey)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field>
                <FieldLabel>{t("importer.file")}</FieldLabel>
                <FileInput
                  ref={fileRef}
                  type="file"
                  accept=".csv,.ofx,.txt,text/csv"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    reset();
                  }}
                />
              </Field>
              <Button
                type="button"
                disabled={!accountId || !file || preview.isPending}
                onClick={runPreview}
              >
                <UploadSimple size={16} />
                {preview.isPending ? t("importer.reading") : t("importer.preview")}
              </Button>
              {wiseConnected && (
                <GhostButton
                  type="button"
                  disabled={!accountId || wisePreview.isPending}
                  onClick={() => runWisePreview()}
                >
                  <ArrowsClockwise size={16} />
                  {wisePreview.isPending
                    ? t("importer.wise.fetching")
                    : t("importer.wise.fetch")}
                </GhostButton>
              )}
            </Controls>
            <BankNote>
              {t("importer.banks")} {t("importer.otherBank")}
              {connections.data?.available && !wiseConnected && (
                <>
                  {" "}
                  <ConnectLink to={settingsPath("connections")}>
                    {t("importer.wise.connectHint")}
                  </ConnectLink>
                </>
              )}
            </BankNote>
          </Card>

          {result && (
            <Done>
              <CheckCircle size={18} weight="fill" />
              {result}
            </Done>
          )}
          {error != null && <ErrorText>{errorText(error)}</ErrorText>}

          {data && (
            <>
              {mode === "wise" && wisePreview.data && (
                <WiseLine>
                  <label htmlFor="wise-since">{t("importer.wise.since")}</label>
                  <SinceInput
                    id="wise-since"
                    type="date"
                    value={wisePreview.data.since}
                    max={wisePreview.data.until.slice(0, 10)}
                    onChange={(e) => {
                      if (e.target.value) void runWisePreview(e.target.value);
                    }}
                  />
                </WiseLine>
              )}
              {mode === "wise" && wisePreview.data && skippedNote(wisePreview.data.skipped) && (
                <Muted>{skippedNote(wisePreview.data.skipped)}</Muted>
              )}
              {mode === "wise" && live.length === 0 ? (
                <Muted>{t("importer.wise.nothingNew")}</Muted>
              ) : (
              <>
              <SummaryRow>
                <Muted as="span">
                  {mode === "wise"
                    ? t("importer.wise.parsedAs", { count: data.summary.total })
                    : t("importer.parsedAs", {
                        parser: data.parser,
                        count: data.summary.total,
                      })}
                </Muted>
                <Badge>{t("importer.countNew", { count: data.summary.new })}</Badge>
                <Badge>
                  {t("importer.countUncategorized", {
                    count: data.summary.uncategorized,
                  })}
                </Badge>
                {data.summary.own_transfer > 0 && (
                  <Badge>
                    {t("importer.countOwnTransfers", {
                      count: data.summary.own_transfer,
                    })}
                  </Badge>
                )}
                {data.summary.card_payment > 0 && (
                  <Badge>
                    {t("importer.countPayments", {
                      count: data.summary.card_payment,
                    })}
                  </Badge>
                )}
                {learnedCount > 0 && (
                  <Badge>{t("importer.countLearned", { count: learnedCount })}</Badge>
                )}
                <Badge>
                  {t("importer.countDuplicate", {
                    count: data.summary.duplicate,
                  })}
                </Badge>
              </SummaryRow>
              <Toolbar>
                <ViewToggle role="group" aria-label={t("importer.viewLabel")}>
                  <button
                    type="button"
                    aria-pressed={view === "grouped"}
                    onClick={() => setView("grouped")}
                  >
                    {t("importer.viewGrouped")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={view === "rows"}
                    onClick={() => setView("rows")}
                  >
                    {t("importer.viewRows")}
                  </button>
                </ViewToggle>
                {view === "grouped" && (
                  <CheckLabel>
                    <input
                      type="checkbox"
                      checked={onlyMissing}
                      onChange={(e) => setOnlyMissing(e.target.checked)}
                    />
                    {t("importer.onlyMissing")}
                  </CheckLabel>
                )}
                <Muted as="span">
                  {t("importer.progress", {
                    done: filledCount,
                    total: live.length,
                  })}
                </Muted>
              </Toolbar>
              <Muted>
                {view === "grouped"
                  ? t("importer.groupedHint")
                  : t("importer.sameMerchantHint")}
              </Muted>

              {view === "grouped" && (
                <TableScroll>
                  <Table>
                    <thead>
                      <tr>
                        <Th>{t("importer.col.merchant")}</Th>
                        <Th $align="right">{t("importer.col.times")}</Th>
                        <Th $align="right">{t("importer.col.total")}</Th>
                        <Th>{t("importer.col.category")}</Th>
                        <Th>{t("importer.col.source")}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownGroups.map((g) => (
                        <tr key={g.id}>
                          <Td>
                            {g.label}
                            {g.label !== g.raw && (
                              <Muted as="span"> · {g.raw}</Muted>
                            )}
                          </Td>
                          <Td $align="right">
                            <Num>{g.count}×</Num>
                          </Td>
                          <Td $align="right">
                            <Num>
                              {g.currency
                                ? formatMoney(g.total.toFixed(2), g.currency)
                                : formatMoney(g.total.toFixed(2))}
                            </Num>
                          </Td>
                          <Td>
                            <RowCategory
                              value={g.category === "mixed" ? "" : g.category}
                              aria-label={t("importer.categoryFor", {
                                name: g.label,
                              })}
                              onChange={(e) =>
                                pickGroup(
                                  g,
                                  e.target.value ? Number(e.target.value) : null,
                                )
                              }
                            >
                              <option value="">
                                {g.payment
                                  ? transferOption(g.paymentKind)
                                  : g.category === "mixed"
                                    ? t("importer.mixed")
                                    : t("common.uncategorized")}
                              </option>
                              {activeCategories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </RowCategory>
                          </Td>
                          <Td>
                            <Source
                              $tone={
                                g.payment
                                  ? "bank"
                                  : g.category === ""
                                  ? "none"
                                  : g.source === "none"
                                    ? "learned"
                                    : g.source
                              }
                            >
                              {sourceText(g)}
                            </Source>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </TableScroll>
              )}

              {view === "rows" && (
              <TableScroll>
                <Table>
                  <thead>
                    <tr>
                      <Th>{t("importer.col.import")}</Th>
                      <Th>{t("importer.col.status")}</Th>
                      <Th>{t("importer.col.date")}</Th>
                      <Th>{t("importer.col.merchant")}</Th>
                      <Th>{t("importer.col.category")}</Th>
                      <Th $align="right">{t("importer.col.amount")}</Th>
                      <Th $align="right">{t("transactions.col.inBase", { currency: getBaseCurrency() })}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const isDup = r.status === "duplicate";
                      return (
                        <tr key={r.key}>
                          <Td>
                            <input
                              type="checkbox"
                              aria-label={t("importer.importRow", { name: r.merchant_raw })}
                              disabled={isDup}
                              checked={!isDup && !skip.has(r.key)}
                              onChange={(e) =>
                                setSkip((s) => {
                                  const next = new Set(s);
                                  e.target.checked
                                    ? next.delete(r.key)
                                    : next.add(r.key);
                                  return next;
                                })
                              }
                            />
                          </Td>
                          <Td>
                            <StatusBadge $status={r.status}>
                              {r.status === "uncategorized" && (
                                <Warning size={12} weight="fill" />
                              )}
                              {t(`importer.status.${r.status}` as TKey)}
                            </StatusBadge>
                          </Td>
                          <Td>{formatDate(r.date)}</Td>
                          <Td>
                            {r.merchant_clean || r.merchant_raw || "—"}
                            {r.merchant_clean && (
                              <Muted as="span"> · {r.merchant_raw}</Muted>
                            )}
                          </Td>
                          <Td>
                            <RowCategory
                              value={categoryFor(r)}
                              disabled={isDup}
                              onChange={(e) =>
                                pickCategory(
                                  r,
                                  e.target.value ? Number(e.target.value) : null,
                                )
                              }
                            >
                              <option value="">
                                {r.status === "card_payment" ||
                                r.status === "own_transfer"
                                  ? transferOption(r.status)
                                  : t("common.uncategorized")}
                              </option>
                              {forPicking(activeCategories, r.direction).map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </RowCategory>
                          </Td>
                          <Td $align="right">
                            <Num>
                              {r.direction === "in" ? "+" : "−"}
                              {formatMoney(r.amount, r.currency)}
                            </Num>{" "}
                            <FlowTag direction={r.direction} />
                          </Td>
                          <Td $align="right">
                            <Num>{formatMoney(r.amount_usd)}</Num>
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </TableScroll>
              )}

              <Row>
                <Button
                  type="button"
                  disabled={importable === 0 || commit.isPending || wiseCommit.isPending}
                  onClick={runCommit}
                >
                  {commit.isPending || wiseCommit.isPending
                    ? t("importer.importing")
                    : t("importer.importRows", { count: importable })}
                </Button>
                <GhostButton type="button" onClick={reset}>
                  {t("importer.discard")}
                </GhostButton>
              </Row>
              </>
              )}
            </>
          )}
        </Stack>
      )}
    </Stack>
  );
}

export function Import() {
  const t = useT();
  return (
    <Stack $gap="lg">
      <PageTitle>{t("importer.title")}</PageTitle>
      <ImportView />
      <ReviewQueue />
    </Stack>
  );
}
