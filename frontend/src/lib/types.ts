// Money and FX rates arrive from the API as strings (never floats) and are
// rendered as-is or formatted for display — never parsed into a JS number
// for arithmetic.

export type AccountKind =
  | "checking"
  | "savings"
  | "credit_card"
  | "cash"
  | "external"
  | "investment";

export type Currency = "USD" | "BRL";

export type CategoryNature =
  | "essential"
  | "discretionary"
  | "setup"
  | "fee"
  | "income"
  | "fixed";

export type TransactionKind = "expense" | "income" | "transfer" | "adjustment";
export type TransactionDirection = "in" | "out";
export type PersonRole = "me" | "roommate" | "parent" | "other";
export type RecurringFrequency = "weekly" | "monthly" | "yearly";
export type ExternalTreatment = "gift" | "owe";

export interface Account {
  id: number;
  name: string;
  institution: string;
  kind: AccountKind;
  currency: Currency;
  opening_balance: string;
  opening_date: string;
  statement_day: number | null;
  due_day: number | null;
  color: string;
  icon: string;
  is_active: boolean;
  sort_order: number;
  owner_person_id: number | null;
  is_owned: boolean;
  balance: string;
  balance_usd: string;
}

export interface Category {
  id: number;
  name: string;
  parent_id: number | null;
  nature: CategoryNature;
  icon: string;
  color: string;
  is_archived: boolean;
  /** How many transactions use it. */
  use_count?: number;
}

export interface Transaction {
  id: number;
  date: string;
  account_id: number;
  direction: TransactionDirection;
  kind: TransactionKind;
  amount: string;
  currency: string;
  fx_rate_to_usd: string;
  amount_usd: string;
  category_id: number | null;
  merchant_raw: string | null;
  merchant_clean: string | null;
  description: string;
  notes: string;
  is_shared: boolean;
  is_reimbursable: boolean;
  excluded_from_my_budget: boolean;
  /** Income explicitly added to a stated-amount pot (pot mode). */
  adds_to_pot: boolean;
  source: string;
  needs_review: boolean;
  tags: string[];
  transfer_group_id: string | null;
  shares: ExpenseShare[];
  created_at: string;
  updated_at: string;
}

export interface ExpenseShare {
  id: number;
  person_id: number;
  share_amount_usd: string;
  settled: boolean;
  /** true: I owe this person; false: they owe me. */
  i_owe: boolean;
}

export interface TransactionPage {
  items: Transaction[];
  total: number;
  page: number;
  page_size: number;
}

export interface AccountBalance {
  id: number;
  name: string;
  institution: string;
  currency: Currency;
  kind: AccountKind;
  is_owned: boolean;
  is_active: boolean;
  balance: string;
  balance_usd: string;
}

export interface DashboardBalances {
  net_worth_usd: string;
  accounts: AccountBalance[];
}

export type TrafficLight = "green" | "warning" | "danger";

/** Money fields are in the user's base currency (`base_currency`); the
 *  `_usd` names are historical. */
export interface DashboardOverview {
  mode: BudgetMode;
  base_currency: Currency;
  pot_source: PotSource | null;
  pot_usd: string | null;
  pot_amount_usd: string | null;
  pot_added_usd: string | null;
  pot_spent_usd: string | null;
  weekly_rate_usd: string;
  as_of: string;
  academic_year_end: string;
  net_worth_usd: string;
  emergency_reserve_usd: string;
  future_committed_costs_usd: string;
  future_recurring_costs_usd: string;
  available_usd: string;
  months_remaining: string;
  monthly_ceiling_usd: string;
  mtd_spend_usd: string;
  remaining_month_usd: string;
  days_remaining_in_month: number;
  daily_rate_usd: string;
  daily_allowance_usd: string;
  projected_month_end_spend_usd: string;
  traffic_light: TrafficLight;
  runway_days: number | null;
  receivables_usd: string;
  liabilities_usd: string;
  month_progress: { elapsed_days: number; total_days: number };
}

export interface CategorySpend {
  category_id: number | null;
  name: string;
  nature: CategoryNature | null;
  color: string;
  amount_usd: string;
}

export interface ByCategory {
  date_from: string;
  date_to: string;
  categories: CategorySpend[] | null;
  months: { month: string; categories: CategorySpend[] }[] | null;
}

export interface MonthSummary {
  month: string;
  is_current: boolean;
  spent_usd: string;
  scheduled_usd: string;
  categories: CategorySpend[];
}

export interface CashflowMonth {
  month: string;
  essential: string;
  discretionary: string;
  setup: string;
  fixed: string;
  fee: string;
  uncategorized: string;
  total_spend: string;
  income: string;
}

export interface PaceDay {
  date: string;
  spent_usd: string | null;
  cumulative_usd: string | null;
  pace_usd: string;
}

export interface MonthPace {
  monthly_ceiling_usd: string;
  days: PaceDay[];
}

export interface ProjectionPoint {
  date: string;
  balance_usd: string;
}

export interface Projection {
  points: ProjectionPoint[];
  committed_costs: { due_date: string; label: string; amount_usd: string }[];
  daily_burn_usd: string;
  zero_crossing_date: string | null;
}

export interface BudgetLine {
  category_id: number | null;
  name: string;
  nature: CategoryNature | null;
  amount_usd: string;
  rollover: boolean;
  rollover_in_usd: string;
  spent_usd: string;
  remaining_usd: string;
}

export interface MonthBudget {
  month: string;
  lines: BudgetLine[];
}

export interface CommittedCost {
  label: string;
  amount_usd: string;
  due_date: string;
}

export interface PlanConfig {
  academic_year_start: string;
  academic_year_end: string;
  emergency_reserve_usd: string;
  committed_costs: CommittedCost[];
}

// ---------------------------------------------------------------- import

export type MerchantMatchType = "contains" | "regex";
export type ImportRowStatus =
  | "new"
  | "duplicate"
  | "uncategorized"
  | "card_payment"
  | "own_transfer";

export interface MerchantRule {
  id: number;
  pattern: string;
  match_type: MerchantMatchType;
  category_id: number | null;
  merchant_clean: string | null;
  priority: number;
  hit_count: number;
}

export interface PreviewRow {
  key: string;
  date: string;
  amount: string;
  direction: TransactionDirection;
  currency: string;
  merchant_raw: string;
  merchant_clean: string | null;
  category_id: number | null;
  category_name: string | null;
  amount_usd: string;
  fx_stale: boolean;
  status: ImportRowStatus;
  external_id: string | null;
  /** Normalised merchant, shared by rows of the same merchant. */
  merchant_key: string;
  /** "rule", "learned" (from the user's history) or null. */
  category_source: "rule" | "learned" | "bank" | null;
  /** The bank's own label for the purchase, "" when the export has none. */
  bank_category: string;
}

export interface ImportPreview {
  parser: string;
  account_id: number;
  filename: string;
  rows: PreviewRow[];
  summary: {
    total: number;
    new: number;
    duplicate: number;
    uncategorized: number;
    card_payment: number;
    own_transfer: number;
  };
}

export interface WisePreview extends ImportPreview {
  /** First day read (the user's calendar). */
  since: string;
  /** End of the window read; the commit reads exactly this window again. */
  until: string;
  /** Activities left out, by reason. */
  skipped: Partial<
    Record<
      "other_currency" | "conversion" | "pending" | "cancelled" | "unreadable",
      number
    >
  >;
}

export interface BankConnection {
  provider: "wise";
  token_hint: string;
  created_at: string;
  last_synced_at: string | null;
  /** Accounts the daily fetch covers (those fetched from Wise once). */
  auto_accounts: string[];
}

export interface BankConnections {
  /** False when the server isn't set up for bank connections. */
  available: boolean;
  connections: BankConnection[];
}

export interface ImportCommitResult {
  batch_id: number;
  parser: string;
  filename: string;
  row_count: number;
  imported_count: number;
  duplicate_count: number;
}

export interface ReviewItem {
  id: number;
  date: string;
  account_id: number;
  amount: string;
  currency: string;
  amount_usd: string;
  merchant_raw: string | null;
  merchant_clean: string | null;
  description: string;
  category_id: number | null;
  direction: TransactionDirection;
  kind: TransactionKind;
  source: string;
}

export interface ReviewQueue {
  items: ReviewItem[];
  total: number;
}

// ------------------------------------------------------------- phase 4

export interface Person {
  id: number;
  name: string;
  role: PersonRole;
  notes: string;
}

export interface PersonBalance {
  person_id: number;
  name: string;
  role: PersonRole;
  owed_to_me_usd: string;
  i_owe_usd: string;
  net_usd: string;
}

export interface Transfer {
  id: number;
  transfer_group_id: string;
  date: string;
  from_account_id: number;
  to_account_id: number;
  amount_out: string;
  currency_out: string;
  amount_in: string;
  currency_in: string;
  explicit_fee: string | null;
  explicit_fee_currency: string | null;
  effective_rate: string;
  market_rate: string;
  fx_cost_usd: string;
  provider: string;
  notes: string;
}

export interface ProviderSummary {
  provider: string;
  count: number;
  fx_cost_usd: string;
  avg_effective_rate: string;
}

export interface TransferSummary {
  count: number;
  total_fx_cost_usd: string;
  providers: ProviderSummary[];
}

export interface RecurringRule {
  id: number;
  name: string;
  account_id: number;
  category_id: number | null;
  amount: string;
  currency: string;
  frequency: RecurringFrequency;
  day_of_month: number;
  start_date: string;
  end_date: string | null;
  auto_create: boolean;
  is_income: boolean;
  last_generated_date: string | null;
}

export interface IncomeEntry {
  id: number;
  date: string;
  account_id: number;
  category: string | null;
  description: string | null;
  amount: string;
  currency: string;
  amount_base: string;
  adds_to_pot: boolean;
}

/** In `currency`, and its value in the base currency. */
export interface CurrencyAmount {
  currency: string;
  amount: string;
  amount_base: string;
}

export interface CurrencyConversion {
  from_currency: string;
  to_currency: string;
  amount_out: string;
  amount_in: string;
  fx_cost: string;
  count: number;
}

/** Currency-neutral: base-currency amounts unless a field says otherwise. */
export interface IncomeSummary {
  base_currency: Currency;
  total_income: string;
  income_by_currency: CurrencyAmount[];
  held: CurrencyAmount[];
  conversions: CurrencyConversion[];
  cumulative_fx_cost: string;
  entries: IncomeEntry[];
}

export interface CardPanel {
  account_id: number;
  name: string;
  currency: string;
  current_balance_usd: string;
  statement_balance_usd: string;
  statement_close_date: string | null;
  due_date: string | null;
  days_until_due: number | null;
  alert: boolean;
}

// ------------------------------------------------------------ budget plan
// Every amount is in the plan's base currency.

export type BudgetMode = "pot" | "monthly";
export type PotSource = "balances" | "amount";
export type LeftoverRule = "rollover" | "sweep";

export interface DatedCost {
  label: string;
  amount: string;
  due_date: string;
}

export interface MonthlyCost {
  label: string;
  amount: string;
}

export interface Plan {
  configured: boolean;
  mode: BudgetMode | null;
  base_currency: Currency;
  base_currency_locked: boolean;
  base_currency_lock_reason: string | null;
  pot: {
    source: PotSource;
    amount: string | null;
    start_date: string;
    end_date: string;
    emergency_reserve: string;
    committed_costs: DatedCost[];
  };
  monthly: {
    income: string | null;
    fixed_costs: MonthlyCost[];
    savings_amount: string;
    savings_account_id: number | null;
    leftover_rule: LeftoverRule;
    start_month: string | null;
    started_on: string | null;
  };
}

export interface PlanUpdate {
  base_currency?: Currency;
  /** UI language, so a new user's starter categories get named in it. */
  locale?: "pt-BR" | "en";
  mode?: BudgetMode;
  pot?: Partial<{
    source: PotSource;
    amount: string | null;
    start_date: string;
    end_date: string;
    emergency_reserve: string;
    committed_costs: DatedCost[];
  }>;
  monthly?: Partial<{
    income: string;
    fixed_costs: MonthlyCost[];
    savings_amount: string;
    savings_account_id: number | null;
    new_savings_account: { name: string; institution?: string; currency?: Currency };
    leftover_rule: LeftoverRule;
  }>;
}

export interface BudgetMonth {
  month: string;
  is_current: boolean;
  income: string;
  fixed_costs: string;
  savings: string;
  base_spendable: string;
  carry_in: string;
  spendable: string;
  spent: string;
  leftover: string;
  leftover_rule: LeftoverRule;
  carry_out: string;
  savings_recorded: boolean;
  swept: string | null;
  sweep_pending: string;
  /** The plan's first month, when it started after the 1st. */
  started_mid_month_on: string | null;
}

export interface MonthlySummary {
  base_currency: Currency;
  current: BudgetMonth;
  months: BudgetMonth[];
  savings_account_id: number | null;
  savings_account_ids: number[];
  total_saved: string;
  savings_history: { month: string; balance: string }[];
}

export interface MovedToSavings {
  transfer_id: number;
  amount_out: string;
  currency_out: string;
  amount_in: string;
  currency_in: string;
}
