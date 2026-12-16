// Presentational pieces of the budget plan form, used by the onboarding
// wizard and by Settings. They render a `PlanDraft` and report edits through
// `onChange`; no fetching or saving happens here.

import { Plus, TrashSimple } from "@phosphor-icons/react";
import styled from "styled-components";

import { formatMoney } from "../../lib/format";
import type { PlanDraft } from "../../lib/planDraft";
import type { Account, BudgetMode, Currency } from "../../lib/types";
import { DecimalInput } from "../DecimalInput";
import {
  Field,
  FieldLabel,
  FormGrid,
  GhostButton,
  Input,
  Muted,
  Select,
  Stack,
} from "../ui";

/* ------------------------------------------------------------- primitives */

const Choices = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: ${({ theme }) => theme.space.md};
`;

const Choice = styled.button<{ $selected: boolean }>`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
  text-align: left;
  padding: ${({ theme }) => theme.space.lg};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.color.bg};
  color: ${({ theme }) => theme.color.text};
  border: 2px solid
    ${({ theme, $selected }) =>
      $selected ? theme.color.primary : theme.color.border};
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;

const ChoiceTitle = styled.span`
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  font-size: ${({ theme }) => theme.fontSize.lg};
`;

const ChoiceText = styled.span`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const Example = styled.span`
  color: ${({ theme }) => theme.color.textFaint};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-variant-numeric: tabular-nums;
`;

const ListRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) auto;
  gap: ${({ theme }) => theme.space.sm};
  align-items: center;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  }
`;

const DatedRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: ${({ theme }) => theme.space.sm};
  align-items: center;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
`;

const Total = styled.p`
  font-variant-numeric: tabular-nums;
  color: ${({ theme }) => theme.color.textMuted};
`;

interface Props {
  draft: PlanDraft;
  onChange: (draft: PlanDraft) => void;
  disabled?: boolean;
}

/* --------------------------------------------------------------- currency */

const CURRENCIES: { code: Currency; label: string; hint: string }[] = [
  { code: "BRL", label: "Brazilian real (R$)", hint: "Your budget and totals in reais." },
  { code: "USD", label: "US dollar ($)", hint: "Your budget and totals in dollars." },
];

export function CurrencyPicker({
  draft,
  onChange,
  disabled,
  lockedReason,
}: Props & { lockedReason?: string | null }) {
  return (
    <Stack $gap="md">
      <Choices>
        {CURRENCIES.map((c) => (
          <Choice
            key={c.code}
            type="button"
            $selected={draft.baseCurrency === c.code}
            disabled={disabled || Boolean(lockedReason)}
            aria-pressed={draft.baseCurrency === c.code}
            onClick={() => onChange({ ...draft, baseCurrency: c.code })}
          >
            <ChoiceTitle>{c.label}</ChoiceTitle>
            <ChoiceText>{c.hint}</ChoiceText>
          </Choice>
        ))}
      </Choices>
      {lockedReason ? (
        <Muted>{lockedReason}</Muted>
      ) : (
        <Muted>
          You can still spend in other currencies: each purchase is converted at
          that day's exchange rate. Once you start recording transactions, the
          base currency can't change.
        </Muted>
      )}
    </Stack>
  );
}

/* ------------------------------------------------------------------- mode */

const MODES: {
  mode: BudgetMode;
  title: string;
  text: string;
  example: (c: Currency) => string;
}[] = [
  {
    mode: "pot",
    title: "A pot until a date",
    text: "You have a sum of money that has to last until a set date — a year abroad, a sabbatical, a grant. The app spreads it over the time left.",
    example: (c) =>
      c === "BRL"
        ? "Example: R$30,000 to last until June 30 → about R$5,000 a month, R$165 a day."
        : "Example: $12,000 to last until June 30 → about $2,000 a month, $65 a day.",
  },
  {
    mode: "monthly",
    title: "A monthly budget",
    text: "You get paid every month. Fixed bills and savings come off the top; what's left is yours to spend that month.",
    example: (c) =>
      c === "BRL"
        ? "Example: R$8,000 income − R$3,000 bills − R$1,000 savings = R$4,000 to spend this month, about R$130 a day."
        : "Example: $5,000 income − $2,000 bills − $500 savings = $2,500 to spend this month, about $80 a day.",
  },
];

export function ModePicker({ draft, onChange, disabled }: Props) {
  return (
    <Choices>
      {MODES.map((m) => (
        <Choice
          key={m.mode}
          type="button"
          $selected={draft.mode === m.mode}
          aria-pressed={draft.mode === m.mode}
          disabled={disabled}
          onClick={() => onChange({ ...draft, mode: m.mode })}
        >
          <ChoiceTitle>{m.title}</ChoiceTitle>
          <ChoiceText>{m.text}</ChoiceText>
          <Example>{m.example(draft.baseCurrency)}</Example>
        </Choice>
      ))}
    </Choices>
  );
}

/* -------------------------------------------------------------------- pot */

export function PotFields({ draft, onChange, disabled }: Props) {
  const pot = draft.pot;
  const set = (patch: Partial<PlanDraft["pot"]>) =>
    onChange({ ...draft, pot: { ...pot, ...patch } });
  const costs = pot.committedCosts;
  const setCost = (i: number, patch: Partial<(typeof costs)[number]>) =>
    set({ committedCosts: costs.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <Stack>
      <Field>
        <FieldLabel>Where is the money?</FieldLabel>
        <Select
          value={pot.source}
          disabled={disabled}
          onChange={(e) => set({ source: e.target.value as typeof pot.source })}
        >
          <option value="amount">I'll enter the amount</option>
          <option value="balances">It's what's in my accounts</option>
        </Select>
        <Muted as="span">
          {pot.source === "amount"
            ? "Money you receive later only joins the pot when you add it."
            : "Your account balances are the pot: money arriving in them counts right away."}
        </Muted>
      </Field>
      <FormGrid>
        {pot.source === "amount" && (
          <Field>
            <FieldLabel>Amount ({draft.baseCurrency})</FieldLabel>
            <DecimalInput
              disabled={disabled}
              value={pot.amount}
              placeholder="0.00"
              onChange={(e) => set({ amount: e.target.value })}
            />
          </Field>
        )}
        <Field>
          <FieldLabel>From</FieldLabel>
          <Input
            type="date"
            disabled={disabled}
            value={pot.startDate}
            onChange={(e) => set({ startDate: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>Has to last until</FieldLabel>
          <Input
            type="date"
            disabled={disabled}
            value={pot.endDate}
            onChange={(e) => set({ endDate: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>Emergency reserve (optional)</FieldLabel>
          <DecimalInput
            disabled={disabled}
            value={pot.reserve}
            placeholder="0.00"
            onChange={(e) => set({ reserve: e.target.value })}
          />
        </Field>
      </FormGrid>

      <Field>
        <FieldLabel>Fixed costs still to pay (set aside before anything else)</FieldLabel>
        <Stack $gap="sm">
          {costs.map((c, i) => (
            <DatedRow key={i}>
              <Input
                placeholder="What (e.g. rent, tuition)"
                disabled={disabled}
                value={c.label}
                onChange={(e) => setCost(i, { label: e.target.value })}
              />
              <DecimalInput
                placeholder="Amount"
                disabled={disabled}
                value={c.amount}
                onChange={(e) => setCost(i, { amount: e.target.value })}
              />
              <Input
                type="date"
                aria-label="Due date"
                disabled={disabled}
                value={c.due_date}
                onChange={(e) => setCost(i, { due_date: e.target.value })}
              />
              {!disabled && (
                <GhostButton
                  type="button"
                  aria-label="Remove cost"
                  onClick={() => set({ committedCosts: costs.filter((_, j) => j !== i) })}
                >
                  <TrashSimple size={14} />
                </GhostButton>
              )}
            </DatedRow>
          ))}
          {!disabled && (
            <GhostButton
              type="button"
              onClick={() =>
                set({
                  committedCosts: [
                    ...costs,
                    { label: "", amount: "", due_date: pot.endDate },
                  ],
                })
              }
            >
              <Plus size={14} /> Add a fixed cost
            </GhostButton>
          )}
        </Stack>
      </Field>
    </Stack>
  );
}

/* ---------------------------------------------------------------- monthly */

export function MonthlyFields({
  draft,
  onChange,
  disabled,
  accounts,
}: Props & { accounts: Account[] }) {
  const m = draft.monthly;
  const set = (patch: Partial<PlanDraft["monthly"]>) =>
    onChange({ ...draft, monthly: { ...m, ...patch } });
  const costs = m.fixedCosts;
  const setCost = (i: number, patch: Partial<(typeof costs)[number]>) =>
    set({ fixedCosts: costs.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const savingsTargets = accounts.filter(
    (a) => a.is_owned && a.kind !== "credit_card",
  );

  return (
    <Stack>
      <FormGrid>
        <Field>
          <FieldLabel>Income per month ({draft.baseCurrency})</FieldLabel>
          <DecimalInput
            disabled={disabled}
            value={m.income}
            placeholder="0.00"
            onChange={(e) => set({ income: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>Savings / investment per month</FieldLabel>
          <DecimalInput
            disabled={disabled}
            value={m.savingsAmount}
            placeholder="0.00"
            onChange={(e) => set({ savingsAmount: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>Savings go to</FieldLabel>
          <Select
            disabled={disabled}
            value={m.savingsTarget}
            onChange={(e) =>
              set({ savingsTarget: e.target.value as PlanDraft["monthly"]["savingsTarget"] })
            }
          >
            <option value="new">A new savings account…</option>
            {savingsTargets.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.name} ({a.currency})
              </option>
            ))}
          </Select>
        </Field>
        {m.savingsTarget === "new" && (
          <Field>
            <FieldLabel>New account's name</FieldLabel>
            <Input
              disabled={disabled}
              value={m.newAccountName}
              onChange={(e) => set({ newAccountName: e.target.value })}
            />
          </Field>
        )}
      </FormGrid>

      <Field>
        <FieldLabel>Fixed costs every month (rent, bills, subscriptions)</FieldLabel>
        <Stack $gap="sm">
          {costs.map((c, i) => (
            <ListRow key={i}>
              <Input
                placeholder="What"
                disabled={disabled}
                value={c.label}
                onChange={(e) => setCost(i, { label: e.target.value })}
              />
              <DecimalInput
                placeholder="Amount"
                disabled={disabled}
                value={c.amount}
                onChange={(e) => setCost(i, { amount: e.target.value })}
              />
              {!disabled && (
                <GhostButton
                  type="button"
                  aria-label="Remove cost"
                  onClick={() => set({ fixedCosts: costs.filter((_, j) => j !== i) })}
                >
                  <TrashSimple size={14} />
                </GhostButton>
              )}
            </ListRow>
          ))}
          {!disabled && (
            <GhostButton
              type="button"
              onClick={() => set({ fixedCosts: [...costs, { label: "", amount: "" }] })}
            >
              <Plus size={14} /> Add a fixed cost
            </GhostButton>
          )}
        </Stack>
        <Muted as="span">
          Spending in categories marked “fixed” (like Rent) and bills from
          recurring rules don't count against what's left to spend — they're
          already taken off the top.
        </Muted>
      </Field>

      <Field>
        <FieldLabel>What's left at the end of a month</FieldLabel>
        <Select
          disabled={disabled}
          value={m.leftoverRule}
          onChange={(e) =>
            set({ leftoverRule: e.target.value as PlanDraft["monthly"]["leftoverRule"] })
          }
        >
          <option value="rollover">Roll it over into next month</option>
          <option value="sweep">Move it to savings and start fresh</option>
        </Select>
        <Muted as="span">
          {m.leftoverRule === "rollover"
            ? "Money left over is added to next month. Overspending is taken from next month too."
            : "Money left over goes to your savings account (one tap on Home) and next month starts from zero."}
        </Muted>
      </Field>
    </Stack>
  );
}

/** A plain-words summary under the monthly fields. The figure itself comes
 *  from the server once saved; this only repeats what was typed. */
export function MonthlyEquation({ draft }: { draft: PlanDraft }) {
  const m = draft.monthly;
  if (!m.income.trim()) return null;
  const parts = [
    `${formatMoney(m.income || "0", draft.baseCurrency)} income`,
    ...m.fixedCosts
      .filter((c) => c.amount.trim())
      .map((c) => `− ${formatMoney(c.amount, draft.baseCurrency)} ${c.label || "fixed"}`),
  ];
  if (m.savingsAmount.trim())
    parts.push(`− ${formatMoney(m.savingsAmount, draft.baseCurrency)} savings`);
  return <Total>{parts.join(" ")} = what's left to spend each month.</Total>;
}
