// Presentational cards for Home, one per budget mode. Data and actions come
// in through props (see pages/home/PlanCards).

import { useState } from "react";
import styled from "styled-components";

import { useT } from "../../i18n";
import {
  decimalSeparator,
  formatMoney,
  formatMonth,
  formatShortDate,
} from "../../lib/format";
import type { Account, BudgetMonth, MonthlySummary } from "../../lib/types";
import { DecimalInput } from "../DecimalInput";
import { EquationList, StatusTag, type EquationLine } from "../placar";
import {
  Button,
  Card,
  CardHead,
  CardTitle,
  ErrorText,
  Field,
  FieldLabel,
  FormGrid,
  Input,
  Muted,
  Num,
  Row,
  Select,
  Stack,
} from "../ui";

const neg = (v: string) => v.trim().startsWith("-");
const abs = (v: string) => v.replace("-", "");

const Lines = styled.dl`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
  font-size: ${({ theme }) => theme.fontSize.sm};

  dt {
    color: ${({ theme }) => theme.color.textMuted};
    font-family: ${({ theme }) => theme.font.mono};
    font-size: ${({ theme }) => theme.fontSize.xs};
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  dd {
    text-align: right;
    font-family: ${({ theme }) => theme.font.mono};
    font-variant-numeric: tabular-nums;
  }
`;

const Action = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
  padding: ${({ theme }) => theme.space.md};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surfaceRaised};
`;

const ActionHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.sm};
`;

const Note = styled.p`
  margin-top: ${({ theme }) => theme.space.md};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const Big = styled(Num)`
  display: block;
  font-size: ${({ theme }) => theme.fontSize.xxl};
  font-weight: ${({ theme }) => theme.fontWeight.black};
  line-height: 1.05;
  letter-spacing: -0.02em;
`;

const FullButton = styled(Button)`
  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    width: 100%;
  }
`;

/* --------------------------------------------------------- the month (G) */

export function MonthBreakdown({ month }: { month: BudgetMonth }) {
  const t = useT();
  const carried = month.carry_in !== "0.00";
  const lines: EquationLine[] = [
    { op: "", label: t("planCards.month.income"), value: month.income },
    { op: "−", label: t("planCards.month.fixed"), value: month.fixed_costs },
    { op: "−", label: t("planCards.month.savings"), value: month.savings },
    ...(carried
      ? [
          {
            op: neg(month.carry_in) ? ("−" as const) : ("+" as const),
            label: neg(month.carry_in)
              ? t("planCards.month.overspentLast")
              : t("planCards.month.leftFromLast"),
            value: abs(month.carry_in),
          },
        ]
      : []),
    {
      op: "=",
      label: t("planCards.month.toSpend"),
      value: month.spendable,
      tone: neg(month.spendable) ? "danger" : "neutral",
    },
    { op: "−", label: t("planCards.month.spent"), value: month.spent },
    {
      op: "=",
      label: t("planCards.month.left"),
      value: month.leftover,
      tone: neg(month.leftover) ? "danger" : "success",
    },
  ];
  return (
    <Card>
      <CardHead>
        <CardTitle>{t("planCards.month.title")}</CardTitle>
      </CardHead>
      <EquationList lines={lines} />
      {month.started_mid_month_on && (
        <Note>
          {t("planCards.month.midMonth", {
            date: formatShortDate(month.started_mid_month_on),
          })}
        </Note>
      )}
      {(neg(month.base_spendable) || month.base_spendable === "0.00") && (
        <ErrorText>{t("planCards.month.nothingLeft")}</ErrorText>
      )}
      <Note>
        {month.leftover_rule === "rollover"
          ? t("planCards.month.rollover")
          : t("planCards.month.sweep")}
      </Note>
    </Card>
  );
}

/* ---------------------------------------------------------------- savings */

function AccountPicker({
  accounts,
  value,
  onChange,
}: {
  accounts: Account[];
  value: string;
  onChange: (v: string) => void;
}) {
  const t = useT();
  return (
    <Field>
      <FieldLabel htmlFor="savings-from">{t("planCards.savings.from")}</FieldLabel>
      <Select
        id="savings-from"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {accounts.map((a) => (
          <option key={a.id} value={String(a.id)}>
            {a.name} ({a.currency})
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function SavingsCard({
  summary,
  sourceAccounts,
  savingsAccountName,
  onRecord,
  onSweep,
  busy,
  error,
}: {
  summary: MonthlySummary;
  /** Accounts money can move out of (own, not the savings account). */
  sourceAccounts: Account[];
  savingsAccountName: string | null;
  onRecord: (fromAccountId: number) => void;
  onSweep: (month: string, fromAccountId: number) => void;
  busy: boolean;
  error: string | null;
}) {
  const t = useT();
  const [from, setFrom] = useState(
    sourceAccounts[0] ? String(sourceAccounts[0].id) : "",
  );
  const fromId = from || (sourceAccounts[0] ? String(sourceAccounts[0].id) : "");
  const current = summary.current;
  const pending = summary.months.filter((m) => m.sweep_pending !== "0.00");
  const needsSavings = current.savings !== "0.00" && !current.savings_recorded;
  const history = summary.savings_history.slice(-6);

  return (
    <Card>
      <CardHead>
        <CardTitle>{t("planCards.savings.title")}</CardTitle>
      </CardHead>
      <Stack $gap="md">
        <div>
          <Big>{formatMoney(summary.total_saved)}</Big>
          <Muted as="p">
            {savingsAccountName
              ? t("planCards.savings.savedIn", { account: savingsAccountName })
              : t("planCards.savings.saved")}
          </Muted>
        </div>

        {(needsSavings || pending.length > 0) && sourceAccounts.length > 0 && (
          <AccountPicker accounts={sourceAccounts} value={fromId} onChange={setFrom} />
        )}

        {needsSavings && (
          <Action>
            <ActionHead>
              <span>
                {t("planCards.savings.notMoved", {
                  amount: formatMoney(current.savings),
                })}
              </span>
              <StatusTag tone="warning">{t("planCards.savings.pending")}</StatusTag>
            </ActionHead>
            {sourceAccounts.length > 0 ? (
              <Row>
                <FullButton
                  type="button"
                  disabled={busy || !fromId}
                  onClick={() => onRecord(Number(fromId))}
                >
                  {t("planCards.savings.moveNow", {
                    amount: formatMoney(current.savings),
                  })}
                </FullButton>
              </Row>
            ) : (
              <Muted>{t("planCards.savings.noSource")}</Muted>
            )}
          </Action>
        )}
        {current.savings !== "0.00" && current.savings_recorded && (
          <Row $gap="sm">
            <StatusTag tone="success">{t("planCards.savings.recorded")}</StatusTag>
            <Muted as="span">{t("planCards.savings.recordedNote")}</Muted>
          </Row>
        )}

        {pending.map((m) => (
          <Action key={m.month}>
            <span>
              {t("planCards.savings.leftOver", {
                month: formatMonth(m.month, "short"),
                amount: formatMoney(m.sweep_pending),
              })}
            </span>
            {sourceAccounts.length > 0 && (
              <Row>
                <FullButton
                  type="button"
                  disabled={busy || !fromId}
                  onClick={() => onSweep(m.month, Number(fromId))}
                >
                  {t("planCards.savings.sweep", { month: formatMonth(m.month, "long") })}
                </FullButton>
              </Row>
            )}
          </Action>
        ))}

        {error && <ErrorText role="alert">{error}</ErrorText>}

        {history.length > 1 && (
          <Lines aria-label={t("planCards.savings.history")}>
            {history.map((p) => (
              <FragmentLine
                key={p.month}
                label={formatMonth(p.month, "short")}
                value={p.balance}
              />
            ))}
          </Lines>
        )}
      </Stack>
    </Card>
  );
}

function FragmentLine({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{formatMoney(value)}</dd>
    </>
  );
}

/* -------------------------------------------------------- add to the pot */

export function AddToPotCard({
  accounts,
  onAdd,
  busy,
  error,
  pot,
  added,
  spent,
  amount,
}: {
  accounts: Account[];
  onAdd: (body: { account_id: number; amount: string; description: string }) => Promise<boolean>;
  busy: boolean;
  error: string | null;
  pot: string;
  added: string;
  spent: string;
  amount: string;
}) {
  const t = useT();
  const [accountId, setAccountId] = useState(accounts[0] ? String(accounts[0].id) : "");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const intoId = accountId || (accounts[0] ? String(accounts[0].id) : "");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!intoId || !value.trim()) return;
    const ok = await onAdd({
      account_id: Number(intoId),
      amount: value.trim(),
      description: note.trim(),
    });
    if (ok) {
      setValue("");
      setNote("");
    }
  }

  return (
    <Card>
      <CardHead>
        <CardTitle>{t("planCards.pot.title")}</CardTitle>
      </CardHead>
      <Stack $gap="md">
        <EquationList
          lines={[
            { op: "", label: t("planCards.pot.startedWith"), value: amount },
            { op: "+", label: t("planCards.pot.added"), value: added },
            { op: "−", label: t("planCards.pot.spent"), value: spent },
            {
              op: "=",
              label: t("planCards.pot.now"),
              value: pot,
              tone: neg(pot) ? "danger" : "success",
            },
          ]}
        />
        <form onSubmit={submit}>
          <Stack $gap="sm">
            <Muted>{t("planCards.pot.received")}</Muted>
            <FormGrid $min="8rem">
              <Field>
                <FieldLabel htmlFor="pot-into">{t("planCards.pot.into")}</FieldLabel>
                <Select
                  id="pot-into"
                  value={intoId}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="pot-amount">{t("planCards.pot.amount")}</FieldLabel>
                <DecimalInput
                  id="pot-amount"
                  value={value}
                  placeholder={`0${decimalSeparator()}00`}
                  onChange={(e) => setValue(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="pot-note">{t("planCards.pot.note")}</FieldLabel>
                <Input
                  id="pot-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Field>
            </FormGrid>
            {error && <ErrorText role="alert">{error}</ErrorText>}
            <Row>
              <FullButton type="submit" disabled={busy || !intoId || !value.trim()}>
                {t("planCards.pot.submit")}
              </FullButton>
            </Row>
          </Stack>
        </form>
        {accounts.length === 0 && <Muted>{t("planCards.pot.noAccounts")}</Muted>}
      </Stack>
    </Card>
  );
}
