// Presentational pieces of the budget plan form, used by the onboarding
// wizard and by Settings. They render a `PlanDraft` and report edits through
// `onChange`; no fetching or saving happens here.

import { Check, Plus, TrashSimple } from "@phosphor-icons/react";
import styled from "styled-components";

import { useT, type TKey } from "../../i18n";
import { decimalSeparator, formatMoneyWhole } from "../../lib/format";
import type { PlanDraft } from "../../lib/planDraft";
import type { Account, BudgetMode, Currency } from "../../lib/types";
import { DecimalInput } from "../DecimalInput";
import { EquationList, type EquationLine } from "../placar";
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
  position: relative;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
  text-align: left;
  padding: ${({ theme }) => theme.space.lg};
  padding-right: ${({ theme }) => theme.space.xxl};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme, $selected }) =>
    $selected ? theme.color.surfaceRaised : theme.color.surface};
  color: ${({ theme }) => theme.color.text};
  border: 2px solid
    ${({ theme, $selected }) =>
      $selected ? theme.color.primary : theme.color.borderSoft};
  font: inherit;
  cursor: pointer;
  transition: border-color ${({ theme }) => theme.transition.base},
    background ${({ theme }) => theme.transition.base};

  &:hover:not(:disabled) {
    border-color: ${({ theme, $selected }) =>
      $selected ? theme.color.primary : theme.color.border};
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

const Tick = styled.span`
  position: absolute;
  top: ${({ theme }) => theme.space.md};
  right: ${({ theme }) => theme.space.md};
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.primary};
  color: ${({ theme }) => theme.color.primaryText};
`;

const ChoiceKicker = styled.span`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
`;

const ChoiceTitle = styled.span`
  font-weight: ${({ theme }) => theme.fontWeight.black};
  font-size: ${({ theme }) => theme.fontSize.lg};
  line-height: 1.15;
`;

const ChoiceText = styled.span`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const Example = styled.span`
  color: ${({ theme }) => theme.color.textFaint};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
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

const Total = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  margin-top: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => theme.space.md};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surfaceRaised};
`;

const TotalNote = styled.p`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  color: ${({ theme }) => theme.color.success};
`;

const zero = () => `0${decimalSeparator()}00`;

interface Props {
  draft: PlanDraft;
  onChange: (draft: PlanDraft) => void;
  disabled?: boolean;
}

/* --------------------------------------------------------------- currency */

const CURRENCIES: { code: Currency; label: TKey; hint: TKey }[] = [
  { code: "BRL", label: "plan.currency.BRL.label", hint: "plan.currency.BRL.hint" },
  { code: "USD", label: "plan.currency.USD.label", hint: "plan.currency.USD.hint" },
];

export function CurrencyPicker({
  draft,
  onChange,
  disabled,
  lockedReason,
}: Props & { lockedReason?: string | null }) {
  const t = useT();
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
            {draft.baseCurrency === c.code && (
              <Tick aria-hidden>
                <Check size={14} weight="bold" />
              </Tick>
            )}
            <ChoiceKicker>{c.code}</ChoiceKicker>
            <ChoiceTitle>{t(c.label)}</ChoiceTitle>
            <ChoiceText>{t(c.hint)}</ChoiceText>
          </Choice>
        ))}
      </Choices>
      {lockedReason ? (
        // The API's reason is a fixed English sentence; show ours.
        <Muted>{t("plan.currencyLocked")}</Muted>
      ) : (
        <Muted>{t("plan.currencyNote")}</Muted>
      )}
    </Stack>
  );
}

/* ------------------------------------------------------------------- mode */

// Example figures per base currency (whole units), as before.
const EXAMPLES: Record<
  BudgetMode,
  Record<Currency, Record<string, string>>
> = {
  pot: {
    BRL: { amount: "30000", month: "5000", day: "165" },
    USD: { amount: "12000", month: "2000", day: "65" },
  },
  monthly: {
    BRL: { income: "8000", bills: "3000", savings: "1000", left: "4000", day: "130" },
    USD: { income: "5000", bills: "2000", savings: "500", left: "2500", day: "80" },
  },
};

const MODES: { mode: BudgetMode; name: TKey; title: TKey; text: TKey; example: TKey }[] = [
  {
    mode: "pot",
    name: "plan.mode.pot.name",
    title: "plan.mode.pot.title",
    text: "plan.mode.pot.text",
    example: "plan.mode.pot.example",
  },
  {
    mode: "monthly",
    name: "plan.mode.monthly.name",
    title: "plan.mode.monthly.title",
    text: "plan.mode.monthly.text",
    example: "plan.mode.monthly.example",
  },
];

function exampleParams(mode: BudgetMode, currency: Currency) {
  const raw = EXAMPLES[mode][currency] ?? EXAMPLES[mode].USD;
  return Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, formatMoneyWhole(v, currency)]),
  );
}

export function ModePicker({ draft, onChange, disabled }: Props) {
  const t = useT();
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
          {draft.mode === m.mode && (
            <Tick aria-hidden>
              <Check size={14} weight="bold" />
            </Tick>
          )}
          <ChoiceKicker>{t(m.name)}</ChoiceKicker>
          <ChoiceTitle>{t(m.title)}</ChoiceTitle>
          <ChoiceText>{t(m.text)}</ChoiceText>
          <Example>{t(m.example, exampleParams(m.mode, draft.baseCurrency))}</Example>
        </Choice>
      ))}
    </Choices>
  );
}

/* -------------------------------------------------------------------- pot */

export function PotFields({ draft, onChange, disabled }: Props) {
  const t = useT();
  const pot = draft.pot;
  const set = (patch: Partial<PlanDraft["pot"]>) =>
    onChange({ ...draft, pot: { ...pot, ...patch } });
  const costs = pot.committedCosts;
  const setCost = (i: number, patch: Partial<(typeof costs)[number]>) =>
    set({ committedCosts: costs.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <Stack>
      <Field>
        <FieldLabel>{t("plan.pot.where")}</FieldLabel>
        <Select
          value={pot.source}
          disabled={disabled}
          onChange={(e) => set({ source: e.target.value as typeof pot.source })}
        >
          <option value="amount">{t("plan.pot.sourceAmount")}</option>
          <option value="balances">{t("plan.pot.sourceBalances")}</option>
        </Select>
        <Muted as="span">
          {pot.source === "amount"
            ? t("plan.pot.amountNote")
            : t("plan.pot.balancesNote")}
        </Muted>
      </Field>
      <FormGrid>
        {pot.source === "amount" && (
          <Field>
            <FieldLabel>{t("plan.pot.amount", { currency: draft.baseCurrency })}</FieldLabel>
            <DecimalInput
              disabled={disabled}
              value={pot.amount}
              placeholder={zero()}
              onChange={(e) => set({ amount: e.target.value })}
            />
          </Field>
        )}
        <Field>
          <FieldLabel>{t("plan.pot.from")}</FieldLabel>
          <Input
            type="date"
            disabled={disabled}
            value={pot.startDate}
            onChange={(e) => set({ startDate: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>{t("plan.pot.until")}</FieldLabel>
          <Input
            type="date"
            disabled={disabled}
            value={pot.endDate}
            onChange={(e) => set({ endDate: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>{t("plan.pot.reserve")}</FieldLabel>
          <DecimalInput
            disabled={disabled}
            value={pot.reserve}
            placeholder={zero()}
            onChange={(e) => set({ reserve: e.target.value })}
          />
        </Field>
      </FormGrid>

      <Field>
        <FieldLabel>{t("plan.pot.costs")}</FieldLabel>
        <Stack $gap="sm">
          {costs.map((c, i) => (
            <DatedRow key={i}>
              <Input
                placeholder={t("plan.pot.costWhat")}
                disabled={disabled}
                value={c.label}
                onChange={(e) => setCost(i, { label: e.target.value })}
              />
              <DecimalInput
                placeholder={t("plan.amount")}
                disabled={disabled}
                value={c.amount}
                onChange={(e) => setCost(i, { amount: e.target.value })}
              />
              <Input
                type="date"
                aria-label={t("plan.pot.dueDate")}
                disabled={disabled}
                value={c.due_date}
                onChange={(e) => setCost(i, { due_date: e.target.value })}
              />
              {!disabled && (
                <GhostButton
                  type="button"
                  aria-label={t("plan.removeCost")}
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
              <Plus size={14} /> {t("plan.addCost")}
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
  const t = useT();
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
          <FieldLabel>{t("plan.monthly.income", { currency: draft.baseCurrency })}</FieldLabel>
          <DecimalInput
            disabled={disabled}
            value={m.income}
            placeholder={zero()}
            onChange={(e) => set({ income: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>{t("plan.monthly.savings")}</FieldLabel>
          <DecimalInput
            disabled={disabled}
            value={m.savingsAmount}
            placeholder={zero()}
            onChange={(e) => set({ savingsAmount: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>{t("plan.monthly.savingsTo")}</FieldLabel>
          <Select
            disabled={disabled}
            value={m.savingsTarget}
            onChange={(e) =>
              set({ savingsTarget: e.target.value as PlanDraft["monthly"]["savingsTarget"] })
            }
          >
            <option value="new">{t("plan.monthly.newAccount")}</option>
            {savingsTargets.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.name} ({a.currency})
              </option>
            ))}
          </Select>
        </Field>
        {m.savingsTarget === "new" && (
          <Field>
            <FieldLabel>{t("plan.monthly.newAccountName")}</FieldLabel>
            <Input
              disabled={disabled}
              value={m.newAccountName}
              onChange={(e) => set({ newAccountName: e.target.value })}
            />
          </Field>
        )}
      </FormGrid>

      <Field>
        <FieldLabel>{t("plan.monthly.costs")}</FieldLabel>
        <Stack $gap="sm">
          {costs.map((c, i) => (
            <ListRow key={i}>
              <Input
                placeholder={t("plan.what")}
                disabled={disabled}
                value={c.label}
                onChange={(e) => setCost(i, { label: e.target.value })}
              />
              <DecimalInput
                placeholder={t("plan.amount")}
                disabled={disabled}
                value={c.amount}
                onChange={(e) => setCost(i, { amount: e.target.value })}
              />
              {!disabled && (
                <GhostButton
                  type="button"
                  aria-label={t("plan.removeCost")}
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
              <Plus size={14} /> {t("plan.addCost")}
            </GhostButton>
          )}
        </Stack>
        <Muted as="span">
          {t("plan.monthly.costsNote")}
        </Muted>
      </Field>

      <Field>
        <FieldLabel>{t("plan.monthly.leftover")}</FieldLabel>
        <Select
          disabled={disabled}
          value={m.leftoverRule}
          onChange={(e) =>
            set({ leftoverRule: e.target.value as PlanDraft["monthly"]["leftoverRule"] })
          }
        >
          <option value="rollover">{t("plan.monthly.rollover")}</option>
          <option value="sweep">{t("plan.monthly.sweep")}</option>
        </Select>
        <Muted as="span">
          {m.leftoverRule === "rollover"
            ? t("plan.monthly.rolloverNote")
            : t("plan.monthly.sweepNote")}
        </Muted>
      </Field>
    </Stack>
  );
}

/** A plain-words summary under the monthly fields. The figure itself comes
 *  from the server once saved; this only repeats what was typed. */
export function MonthlyEquation({ draft }: { draft: PlanDraft }) {
  const t = useT();
  const m = draft.monthly;
  if (!m.income.trim()) return null;
  const currency = draft.baseCurrency;
  const lines: EquationLine[] = [
    { op: "", label: t("plan.monthly.eqIncome"), value: m.income || "0", currency },
    ...m.fixedCosts
      .filter((c) => c.amount.trim())
      .map((c) => ({
        op: "−" as const,
        label: c.label || t("plan.monthly.eqFixed"),
        value: c.amount,
        currency,
      })),
  ];
  if (m.savingsAmount.trim())
    lines.push({
      op: "−",
      label: t("plan.monthly.eqSavings"),
      value: m.savingsAmount,
      currency,
    });
  // The total itself comes from the server once saved; no sum here.
  return (
    <Total>
      <EquationList lines={lines} />
      <TotalNote>{t("plan.monthly.eqResult")}</TotalNote>
    </Total>
  );
}

// lib/planDraft's draftProblem answers in English; map its sentences to keys
// so callers can store a key and translate at render.
const PROBLEMS: Record<string, TKey> = {
  "Choose how you want to budget.": "plan.problem.chooseMode",
  "How much money is in the pot?": "plan.problem.potAmount",
  "When does the money need to last until?": "plan.problem.endDate",
  "The end date must be after the start date.": "plan.problem.endAfterStart",
  "How much do you receive per month?": "plan.problem.income",
  "Choose where your savings go.": "plan.problem.savingsTarget",
  "Name the savings account.": "plan.problem.savingsName",
};

/** A draftProblem() sentence as a translation key (or the sentence itself
 *  if it's unknown); render it with tMaybe. */
export function planProblemKey(problem: string): string {
  return PROBLEMS[problem] ?? problem;
}
