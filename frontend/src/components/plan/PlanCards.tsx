// Presentational cards for Home, one per budget mode. Data and actions come
// in through props (see pages/home/usePlanCards).

import { useState } from "react";
import styled from "styled-components";

import { formatMoney, formatShortDate, shortMonth } from "../../lib/format";
import type { Account, BudgetMonth, MonthlySummary } from "../../lib/types";
import { DecimalInput } from "../DecimalInput";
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
  Row,
  Select,
  Stack,
} from "../ui";

const neg = (v: string) => v.trim().startsWith("-");

const Lines = styled.dl`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-variant-numeric: tabular-nums;

  dt {
    color: ${({ theme }) => theme.color.textMuted};
  }

  dd {
    text-align: right;
  }
`;

const TotalLine = styled.dd<{ $negative?: boolean }>`
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme, $negative }) =>
    $negative ? theme.color.danger : theme.color.text};
`;

const Rule = styled.div`
  grid-column: 1 / -1;
  border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
`;

const Action = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
  padding: ${({ theme }) => theme.space.md};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.bg};
  border: 1px solid ${({ theme }) => theme.color.borderSoft};
`;

const Note = styled.p`
  margin-top: ${({ theme }) => theme.space.md};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const Big = styled.span`
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  font-variant-numeric: tabular-nums;
`;

/* --------------------------------------------------------- the month (G) */

export function MonthBreakdown({ month }: { month: BudgetMonth }) {
  const carried = month.carry_in !== "0.00";
  return (
    <Card>
      <CardHead>
        <CardTitle>This month's money</CardTitle>
      </CardHead>
      <Lines>
        <dt>Income</dt>
        <dd>{formatMoney(month.income)}</dd>
        <dt>Fixed costs</dt>
        <dd>− {formatMoney(month.fixed_costs)}</dd>
        <dt>Savings</dt>
        <dd>− {formatMoney(month.savings)}</dd>
        {carried && (
          <>
            <dt>{neg(month.carry_in) ? "Overspent last month" : "Left from last month"}</dt>
            <dd>
              {neg(month.carry_in) ? "− " : "+ "}
              {formatMoney(month.carry_in.replace("-", ""))}
            </dd>
          </>
        )}
        <Rule />
        <dt>To spend this month</dt>
        <TotalLine $negative={neg(month.spendable)}>
          {formatMoney(month.spendable)}
        </TotalLine>
        <dt>Spent so far</dt>
        <dd>− {formatMoney(month.spent)}</dd>
        <dt>Left</dt>
        <TotalLine $negative={neg(month.leftover)}>
          {formatMoney(month.leftover)}
        </TotalLine>
      </Lines>
      {month.started_mid_month_on && (
        <Note>
          You started on {formatShortDate(month.started_mid_month_on)}, mid-month.
          This month still counts in full: anything you spent before then isn't
          recorded, so the daily pace may look generous. From next month on,
          the numbers are exact.
        </Note>
      )}
      {(neg(month.base_spendable) || month.base_spendable === "0.00") && (
        <ErrorText>
          Fixed costs and savings take all of your income: there's nothing left
          to spend. Review your plan in Settings.
        </ErrorText>
      )}
      <Note>
        {month.leftover_rule === "rollover"
          ? "What's left at the end of the month rolls over into next month."
          : "What's left at the end of the month goes to savings."}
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
  return (
    <Field>
      <FieldLabel>From</FieldLabel>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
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
        <CardTitle>Savings</CardTitle>
      </CardHead>
      <Stack $gap="md">
        <div>
          <Big>{formatMoney(summary.total_saved)}</Big>
          <Muted as="p">
            saved{savingsAccountName ? ` in ${savingsAccountName}` : ""}
          </Muted>
        </div>

        {(needsSavings || pending.length > 0) && sourceAccounts.length > 0 && (
          <AccountPicker accounts={sourceAccounts} value={fromId} onChange={setFrom} />
        )}

        {needsSavings && (
          <Action>
            <span>
              This month's savings: {formatMoney(current.savings)} not moved yet.
            </span>
            {sourceAccounts.length > 0 ? (
              <Row>
                <Button
                  type="button"
                  disabled={busy || !fromId}
                  onClick={() => onRecord(Number(fromId))}
                >
                  Move {formatMoney(current.savings)} to savings
                </Button>
              </Row>
            ) : (
              <Muted>Add an account in Settings to move money from.</Muted>
            )}
          </Action>
        )}
        {current.savings !== "0.00" && current.savings_recorded && (
          <Muted>This month's savings are recorded.</Muted>
        )}

        {pending.map((m) => (
          <Action key={m.month}>
            <span>
              {shortMonth(m.month)}: {formatMoney(m.sweep_pending)} left over.
            </span>
            {sourceAccounts.length > 0 && (
              <Row>
                <Button
                  type="button"
                  disabled={busy || !fromId}
                  onClick={() => onSweep(m.month, Number(fromId))}
                >
                  Move it to savings
                </Button>
              </Row>
            )}
          </Action>
        ))}

        {error && <ErrorText role="alert">{error}</ErrorText>}

        {history.length > 1 && (
          <Lines>
            {history.map((p) => (
              <FragmentLine key={p.month} label={shortMonth(p.month)} value={p.balance} />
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
        <CardTitle>The pot</CardTitle>
      </CardHead>
      <Stack $gap="md">
        <Lines>
          <dt>Started with</dt>
          <dd>{formatMoney(amount)}</dd>
          <dt>Added since</dt>
          <dd>+ {formatMoney(added)}</dd>
          <dt>Spent since</dt>
          <dd>− {formatMoney(spent)}</dd>
          <Rule />
          <dt>In the pot now</dt>
          <TotalLine $negative={neg(pot)}>{formatMoney(pot)}</TotalLine>
        </Lines>
        <form onSubmit={submit}>
          <Stack $gap="sm">
            <Muted>Received money? Add it to the pot.</Muted>
            <FormGrid $min="8rem">
              <Field>
                <FieldLabel>Into</FieldLabel>
                <Select value={intoId} onChange={(e) => setAccountId(e.target.value)}>
                  {accounts.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field>
                <FieldLabel>Amount</FieldLabel>
                <DecimalInput
                  value={value}
                  placeholder="0.00"
                  onChange={(e) => setValue(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Note</FieldLabel>
                <Input value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </FormGrid>
            {error && <ErrorText role="alert">{error}</ErrorText>}
            <Row>
              <Button type="submit" disabled={busy || !intoId || !value.trim()}>
                Add to the pot
              </Button>
            </Row>
          </Stack>
        </form>
        {accounts.length === 0 && <Muted>Add an account in Settings first.</Muted>}
      </Stack>
    </Card>
  );
}
