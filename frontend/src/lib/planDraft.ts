// Editable form state for the budget plan, shared by the onboarding wizard
// and Settings. Pure functions only: no rendering, no fetching. Amounts stay
// strings end to end (the server does all money arithmetic).

import type {
  BudgetMode,
  Currency,
  DatedCost,
  LeftoverRule,
  MonthlyCost,
  Plan,
  PlanUpdate,
  PotSource,
} from "./types";
import { t } from "../i18n";
import { localISODate } from "./format";

/** "new" = create an investment account named `newAccountName`. */
export type SavingsTarget = "" | "new" | `${number}`;

export interface PlanDraft {
  baseCurrency: Currency;
  mode: BudgetMode | null;
  pot: {
    source: PotSource;
    amount: string;
    startDate: string;
    endDate: string;
    reserve: string;
    committedCosts: DatedCost[];
  };
  monthly: {
    income: string;
    fixedCosts: MonthlyCost[];
    savingsAmount: string;
    savingsTarget: SavingsTarget;
    newAccountName: string;
    leftoverRule: LeftoverRule;
  };
}

const isoToday = () => localISODate();

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return localISODate(d);
}

export function draftFromPlan(plan: Plan): PlanDraft {
  const fresh = !plan.configured;
  return {
    baseCurrency: plan.base_currency,
    mode: plan.mode,
    pot: {
      // A new pot defaults to a stated amount, starting today.
      source: fresh ? "amount" : plan.pot.source,
      amount: plan.pot.amount ?? "",
      startDate: fresh ? isoToday() : plan.pot.start_date,
      endDate: fresh ? addDays(isoToday(), 180) : plan.pot.end_date,
      reserve: plan.pot.emergency_reserve === "0.00" ? "" : plan.pot.emergency_reserve,
      committedCosts: plan.pot.committed_costs,
    },
    monthly: {
      income: plan.monthly.income ?? "",
      fixedCosts: plan.monthly.fixed_costs,
      savingsAmount:
        plan.monthly.savings_amount === "0.00" ? "" : plan.monthly.savings_amount,
      savingsTarget:
        plan.monthly.savings_account_id !== null
          ? `${plan.monthly.savings_account_id}`
          : "new",
      // In the UI language: a pt-BR user gets "Poupança", not "Savings".
      newAccountName: t("plan.monthly.defaultSavingsName"),
      leftoverRule: plan.monthly.leftover_rule,
    },
  };
}

const filled = (s: string) => s.trim() !== "";

/** A stated amount starts on the date typed (spending since then comes off
 *  it). A pot made of the account balances has no start to ask for: it is
 *  today's balances, so it starts today. */
function potStart(draft: PlanDraft): string {
  return draft.pot.source === "amount" ? draft.pot.startDate : isoToday();
}

/** The request for `PUT /api/plan`. Only the chosen mode's numbers are
 *  sent; the other mode's stay as they were. */
export function draftToUpdate(draft: PlanDraft): PlanUpdate {
  const body: PlanUpdate = { base_currency: draft.baseCurrency };
  if (draft.mode) body.mode = draft.mode;

  if (draft.mode === "pot") {
    const p = draft.pot;
    body.pot = {
      source: p.source,
      amount: p.source === "amount" ? p.amount.trim() || null : undefined,
      start_date: potStart(draft),
      end_date: p.endDate,
      emergency_reserve: p.reserve.trim() || "0",
      committed_costs: p.committedCosts.filter(
        (c) => filled(c.label) && filled(c.amount) && c.due_date,
      ),
    };
  } else if (draft.mode === "monthly") {
    const m = draft.monthly;
    const savings = m.savingsAmount.trim() || "0";
    body.monthly = {
      income: m.income.trim(),
      fixed_costs: m.fixedCosts.filter((c) => filled(c.label) && filled(c.amount)),
      savings_amount: savings,
      leftover_rule: m.leftoverRule,
    };
    if (m.savingsTarget === "new") {
      if (filled(m.newAccountName) && savings !== "0") {
        body.monthly.new_savings_account = { name: m.newAccountName.trim() };
      }
    } else if (m.savingsTarget !== "") {
      body.monthly.savings_account_id = Number(m.savingsTarget);
    }
  }
  return body;
}

/** A short, plain reason the draft can't be saved yet, or null. The server
 *  validates again. */
export function draftProblem(draft: PlanDraft): string | null {
  if (!draft.mode) return "Choose how you want to budget.";
  if (draft.mode === "pot") {
    if (draft.pot.source === "amount" && !filled(draft.pot.amount))
      return "How much money is in the pot?";
    if (!draft.pot.endDate) return "When does the money need to last until?";
    if (draft.pot.endDate <= potStart(draft))
      return "The end date must be after the start date.";
  } else {
    if (!filled(draft.monthly.income)) return "How much do you receive per month?";
    const saving = filled(draft.monthly.savingsAmount) && draft.monthly.savingsAmount.trim() !== "0";
    if (saving && draft.monthly.savingsTarget === "")
      return "Choose where your savings go.";
    if (saving && draft.monthly.savingsTarget === "new" && !filled(draft.monthly.newAccountName))
      return "Name the savings account.";
  }
  return null;
}
