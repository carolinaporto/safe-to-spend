import {
  CaretDown,
  CheckCircle,
  UploadSimple,
  Warning,
} from "@phosphor-icons/react";
import { useId, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
  useImportCommit,
  useImportPreview,
} from "../lib/queries";
import type { ImportRowStatus, PreviewRow } from "../lib/types";
import type { Theme } from "../theme";
import { revealElement, useUrlIntent } from "./ledger/focus";

const PARSERS = ["auto", "chase", "amex", "wise", "generic"];

const STATUS_TOKEN: Record<ImportRowStatus, keyof Theme["color"]> = {
  new: "success",
  duplicate: "textFaint",
  uncategorized: "warning",
};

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
  const t = useT();

  const [accountId, setAccountId] = useState<number | "">("");
  const [parser, setParser] = useState("auto");
  const [file, setFile] = useState<File | null>(null);
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [error, setError] = useState<UiError>(null);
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

  const rows = preview.data?.rows ?? [];
  const activeCategories = (categories.data ?? []).filter((c) => !c.is_archived);

  const importable = useMemo(
    () =>
      rows.filter((r) => r.status !== "duplicate" && !skip.has(r.key)).length,
    [rows, skip],
  );

  function reset() {
    preview.reset();
    setOverrides({});
    setSkip(new Set());
    setResult(null);
  }

  async function runPreview() {
    setError(null);
    setResult(null);
    if (!accountId || !file) return;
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
    if (!accountId || !file) return;
    try {
      const res = await commit.mutateAsync({
        accountId,
        parser: parser === "auto" ? "" : parser,
        file,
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
      for (const other of preview.data?.rows ?? []) {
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

  function categoryFor(r: PreviewRow): number | "" {
    const o = overrides[r.key];
    if (o !== undefined) return o ?? "";
    return r.category_id ?? "";
  }

  const showBody = open || !collapsible;
  const learnedCount = (preview.data?.rows ?? []).filter(
    (r) => r.category_source === "learned" && r.status !== "duplicate",
  ).length;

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
                  accept=".csv,text/csv"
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
            </Controls>
          </Card>

          {result && (
            <Done>
              <CheckCircle size={18} weight="fill" />
              {result}
            </Done>
          )}
          {error != null && <ErrorText>{errorText(error)}</ErrorText>}

          {preview.data && (
            <>
              <SummaryRow>
                <Muted as="span">
                  {t("importer.parsedAs", {
                    parser: preview.data.parser,
                    count: preview.data.summary.total,
                  })}
                </Muted>
                <Badge>{t("importer.countNew", { count: preview.data.summary.new })}</Badge>
                <Badge>
                  {t("importer.countUncategorized", {
                    count: preview.data.summary.uncategorized,
                  })}
                </Badge>
                {learnedCount > 0 && (
                  <Badge>{t("importer.countLearned", { count: learnedCount })}</Badge>
                )}
                <Badge>
                  {t("importer.countDuplicate", {
                    count: preview.data.summary.duplicate,
                  })}
                </Badge>
              </SummaryRow>
              {preview.data.summary.uncategorized > 0 && (
                <Muted>{t("importer.sameMerchantHint")}</Muted>
              )}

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
                              <option value="">{t("common.uncategorized")}</option>
                              {activeCategories.map((c) => (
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
                            </Num>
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

              <Row>
                <Button
                  type="button"
                  disabled={importable === 0 || commit.isPending}
                  onClick={runCommit}
                >
                  {commit.isPending
                    ? t("importer.importing")
                    : t("importer.importRows", { count: importable })}
                </Button>
                <GhostButton type="button" onClick={reset}>
                  {t("importer.discard")}
                </GhostButton>
              </Row>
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
