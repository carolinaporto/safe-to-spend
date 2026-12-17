import {
  ArrowRight,
  PencilSimple,
  TrashSimple,
  X,
} from "@phosphor-icons/react";
import { useMemo, useRef, useState } from "react";
import styled from "styled-components";

import { ConversionCostChart, TransferCostChart } from "../components/charts";
import { DecimalInput } from "../components/DecimalInput";
import {
  Actions,
  FormFoot,
  FormHead,
  FormPanel,
  IconButton,
  PhoneOnly,
  Primary,
  Secondary,
  WideTd,
  WideTh,
} from "../components/listing";
import {
  Button,
  Card,
  CardTitle,
  ErrorText,
  Field,
  FieldLabel,
  Input,
  Muted,
  PageTitle,
  Select,
  Stack,
  Table,
  TableScroll,
  Num,
  Td,
  Th,
} from "../components/ui";
import { useT } from "../i18n";
import { errorText, type UiError } from "../i18n/errors";
import { ApiError } from "../lib/api";
import {
  formatDate,
  formatDecimal,
  formatMoney,
  localISODate,
} from "../lib/format";
import { useMeta } from "../lib/meta";
import {
  useAccounts,
  useCreateTransfer,
  useDeleteTransfer,
  useTransfers,
  useTransferSummary,
  useUpdateTransfer,
} from "../lib/queries";
import type { Transfer } from "../lib/types";
import { revealElement, useUrlIntent } from "./ledger/focus";

const today = () => localISODate();

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: ${({ theme }) => theme.space.lg};
`;

const SectionTitle = styled(CardTitle)`
  margin-bottom: ${({ theme }) => theme.space.md};
`;

const Stat = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xxs};
  margin-bottom: ${({ theme }) => theme.space.lg};
`;

const StatValue = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xxl};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
`;

const RouteCell = styled.span`
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.xs};

  svg {
    color: ${({ theme }) => theme.color.textMuted};
  }
`;

/** "21.75" → true, "0.00" / "-1.20" → false; read off the digits, no float. */
const costsSomething = (amount: string) =>
  !amount.trim().startsWith("-") && /[1-9]/.test(amount);

const emptyDraft = {
  from_account_id: "",
  to_account_id: "",
  amount_out: "",
  amount_in: "",
  market_rate: "",
  provider: "",
  date: today(),
};

/**
 * Transfers content without a page title (Lançamentos → Transferências):
 * FX-cost summary first, then the record form, then history.
 * `?new=transfer` scrolls to the form and focuses its first field.
 */
export function TransfersView() {
  const accounts = useAccounts();
  const transfers = useTransfers();
  const summary = useTransferSummary();
  const create = useCreateTransfer();
  const update = useUpdateTransfer();
  const remove = useDeleteTransfer();
  const meta = useMeta();
  const t = useT();
  const [draft, setDraft] = useState(emptyDraft);
  const [editingId, setEditingId] = useState<number | null>(null);
  // The form shows only when asked for: "New transfer", an edit, or ?new=transfer.
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState<UiError>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const firstFieldRef = useRef<HTMLSelectElement>(null);

  function revealForm() {
    revealElement(formRef.current);
    firstFieldRef.current?.focus({ preventScroll: true });
  }

  useUrlIntent("new", "transfer", () => {
    if (meta.demo_mode) return true; // no form to show
    setFormOpen(true);
    if (!firstFieldRef.current) return false; // next frame, once it's drawn
    revealForm();
    return true;
  });

  function editTransfer(tr: Transfer) {
    setEditingId(tr.id);
    setDraft({
      from_account_id: String(tr.from_account_id),
      to_account_id: String(tr.to_account_id),
      amount_out: tr.amount_out,
      amount_in: tr.amount_in,
      market_rate: "",
      provider: tr.provider,
      date: tr.date.slice(0, 10),
    });
    setError(null);
    setFormOpen(true);
    requestAnimationFrame(revealForm);
  }

  function cancelEdit() {
    setEditingId(null);
    setFormOpen(false);
    setDraft(emptyDraft);
    setError(null);
  }

  const accountName = useMemo(
    () => new Map((accounts.data ?? []).map((a) => [a.id, a] as const)),
    [accounts.data],
  );

  const preview = useMemo(() => {
    const out = Number.parseFloat(draft.amount_out);
    const inn = Number.parseFloat(draft.amount_in);
    if (!out || !inn) return null;
    return (inn / out).toFixed(6);
  }, [draft.amount_out, draft.amount_in]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body = {
      date: draft.date,
      from_account_id: Number(draft.from_account_id),
      to_account_id: Number(draft.to_account_id),
      amount_out: draft.amount_out,
      amount_in: draft.amount_in,
      provider: draft.provider,
      ...(draft.market_rate ? { market_rate: draft.market_rate } : {}),
    };
    try {
      if (editingId !== null) {
        await update.mutateAsync({ id: editingId, ...body });
        cancelEdit();
      } else {
        await create.mutateAsync(body);
        setDraft({ ...emptyDraft, date: draft.date, provider: draft.provider });
        setFormOpen(false);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err : "transfers.couldNotSave");
    }
  }

  const activeAccounts = (accounts.data ?? []).filter(
    (a) => a.is_owned && a.is_active,
  );

  return (
    <Stack $gap="xl">
      <Grid>
        <Card>
          <Stat>
            <SectionTitle>{t("transfers.cumulativeCost")}</SectionTitle>
            <StatValue>
              {formatMoney(summary.data?.total_fx_cost_usd ?? "0")}
            </StatValue>
            <Muted>
              {t("transfers.costHint", { count: summary.data?.count ?? 0 })}
            </Muted>
          </Stat>
          {summary.data && summary.data.providers.length > 0 && (
            <TableScroll>
              <Table>
                <thead>
                  <tr>
                    <Th>{t("transfers.provider")}</Th>
                    <Th $align="right">{t("transfers.count")}</Th>
                    <Th $align="right">{t("transfers.avgRate")}</Th>
                    <Th $align="right">{t("transfers.fxCost")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {summary.data.providers.map((p) => (
                    <tr key={p.provider}>
                      <Td>{p.provider}</Td>
                      <Td $align="right">
                        <Num>{p.count}</Num>
                      </Td>
                      <Td $align="right">
                        <Num>{formatDecimal(p.avg_effective_rate, 4)}</Num>
                      </Td>
                      <Td $align="right">
                        <Num>{formatMoney(p.fx_cost_usd)}</Num>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
          )}
        </Card>
        <Card>
          <SectionTitle>{t("transfers.costOverTime")}</SectionTitle>
          {transfers.data && (
            <TransferCostChart transfers={transfers.data} />
          )}
        </Card>
        <Card>
          <SectionTitle>{t("transfers.costPerConversion")}</SectionTitle>
          {transfers.data && (
            <ConversionCostChart transfers={transfers.data} />
          )}
        </Card>
      </Grid>

      {!meta.demo_mode && formOpen && (
        <div ref={formRef}>
          <FormPanel onSubmit={submit}>
            <FormHead>
              <h3>
                {editingId !== null
                  ? t("transfers.editTitle", { id: editingId })
                  : t("transfers.logTitle")}
              </h3>
              <IconButton
                type="button"
                aria-label={t("common.close")}
                onClick={cancelEdit}
              >
                <X size={18} />
              </IconButton>
            </FormHead>
            <Field>
              <FieldLabel>{t("transfers.from")}</FieldLabel>
              <Select
                ref={firstFieldRef}
                required
                value={draft.from_account_id}
                onChange={(e) =>
                  setDraft({ ...draft, from_account_id: e.target.value })
                }
              >
                <option value="">{t("common.select")}</option>
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("transfers.to")}</FieldLabel>
              <Select
                required
                value={draft.to_account_id}
                onChange={(e) =>
                  setDraft({ ...draft, to_account_id: e.target.value })
                }
              >
                <option value="">{t("common.select")}</option>
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("transfers.amountOut")}</FieldLabel>
              <DecimalInput
                required
                value={draft.amount_out}
                onChange={(e) =>
                  setDraft({ ...draft, amount_out: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("transfers.amountIn")}</FieldLabel>
              <DecimalInput
                required
                value={draft.amount_in}
                onChange={(e) =>
                  setDraft({ ...draft, amount_in: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("transfers.marketRate")}</FieldLabel>
              <DecimalInput
                placeholder={t("transfers.midMarket")}
                value={draft.market_rate}
                onChange={(e) =>
                  setDraft({ ...draft, market_rate: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("transfers.provider")}</FieldLabel>
              <Input
                value={draft.provider}
                onChange={(e) =>
                  setDraft({ ...draft, provider: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("transfers.date")}</FieldLabel>
              <Input
                type="date"
                value={draft.date}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
              />
            </Field>
            <FormFoot>
              <Button
                type="submit"
                disabled={create.isPending || update.isPending}
              >
                {editingId !== null
                  ? t("transfers.saveChanges")
                  : t("transfers.addTransfer")}
              </Button>
              {preview && (
                <p>
                  {t("transfers.effectivePreview", {
                    rate: formatDecimal(preview, 4),
                  })}
                </p>
              )}
            </FormFoot>
          </FormPanel>
          {error != null && <ErrorText>{errorText(error)}</ErrorText>}
        </div>
      )}

      <Card>
        <SectionTitle>{t("transfers.history")}</SectionTitle>
        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>{t("transfers.route")}</Th>
                <WideTh $align="right">{t("transfers.out")}</WideTh>
                <Th $align="right">{t("transfers.in")}</Th>
                <WideTh $align="right">{t("transfers.effective")}</WideTh>
                <WideTh $align="right">{t("transfers.fxCost")}</WideTh>
                <Th />
              </tr>
            </thead>
            <tbody>
              {(transfers.data ?? []).map((tr) => (
                <tr key={tr.id}>
                  <Td>
                    <Primary>
                      <RouteCell>
                        {accountName.get(tr.from_account_id)?.name ?? "?"}
                        <ArrowRight size={12} aria-hidden />
                        {accountName.get(tr.to_account_id)?.name ?? "?"}
                      </RouteCell>
                    </Primary>
                    <Secondary>
                      {formatDate(tr.date)}
                      {tr.provider ? ` · ${tr.provider}` : ""}
                    </Secondary>
                  </Td>
                  <WideTd $align="right">
                    <Num>{formatMoney(tr.amount_out, tr.currency_out)}</Num>
                  </WideTd>
                  <Td $align="right">
                    <Num>{formatMoney(tr.amount_in, tr.currency_in)}</Num>
                    <PhoneOnly>
                      {t("transfers.out")} {formatMoney(tr.amount_out, tr.currency_out)}
                    </PhoneOnly>
                  </Td>
                  <WideTd $align="right">
                    <Num>{formatDecimal(tr.effective_rate, 4)}</Num>
                    {tr.market_rate && (
                      <Secondary>
                        {t("transfers.market")} {formatDecimal(tr.market_rate, 4)}
                      </Secondary>
                    )}
                  </WideTd>
                  <WideTd $align="right">
                    <Num $tone={costsSomething(tr.fx_cost_usd) ? "warning" : undefined}>
                      {formatMoney(tr.fx_cost_usd)}
                    </Num>
                  </WideTd>
                  <Td>
                    {!meta.demo_mode && (
                      <Actions>
                        <IconButton
                          type="button"
                          aria-label={t("transfers.editAria")}
                          onClick={() => editTransfer(tr)}
                        >
                          <PencilSimple size={18} />
                        </IconButton>
                        <IconButton
                          type="button"
                          $danger
                          aria-label={t("transfers.deleteAria")}
                          onClick={() => {
                            if (window.confirm(t("transfers.confirmDelete")))
                              remove.mutate(tr.id);
                          }}
                        >
                          <TrashSimple size={18} />
                        </IconButton>
                      </Actions>
                    )}
                  </Td>
                </tr>
              ))}
              {(transfers.data ?? []).length === 0 && (
                <tr>
                  <Td colSpan={6}>
                    <Muted>{t("transfers.empty")}</Muted>
                  </Td>
                </tr>
              )}
            </tbody>
          </Table>
        </TableScroll>
      </Card>
    </Stack>
  );
}

export function Transfers() {
  const t = useT();
  return (
    <Stack $gap="xl">
      <PageTitle>{t("transfers.title")}</PageTitle>
      <TransfersView />
    </Stack>
  );
}
