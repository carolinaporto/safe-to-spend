// Home's mode-specific cards: wires the plan's data and actions to the
// presentational cards in components/plan/PlanCards.

import { useState } from "react";

import {
  AddToPotCard,
  MonthBreakdown,
  SavingsCard,
} from "../../components/plan/PlanCards";
import { useToast } from "../../components/Toast";
import { t } from "../../i18n";
import { errorMessage } from "../../i18n/errors";
import { formatMoney } from "../../lib/format";
import {
  useAccounts,
  useAddToPot,
  useMonthlySummary,
  useRecordSavings,
  useSweepLeftover,
} from "../../lib/queries";
import type { DashboardOverview } from "../../lib/types";

export function MonthlyCards() {
  const summary = useMonthlySummary(true);
  const accounts = useAccounts();
  const record = useRecordSavings();
  const sweep = useSweepLeftover();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);

  if (!summary.data) return null;
  const all = accounts.data ?? [];
  const savingsIds = new Set(summary.data.savings_account_ids);
  const sources = all.filter(
    (a) =>
      a.is_owned &&
      a.is_active &&
      a.kind !== "credit_card" &&
      !savingsIds.has(a.id),
  );
  const destination = all.find((a) => a.id === summary.data.savings_account_id);

  async function run(action: () => Promise<{ amount_in: string; currency_in: string }>) {
    setError(null);
    try {
      const moved = await action();
      toast.success(
        t("planCards.savings.moved", {
          amount: formatMoney(moved.amount_in, moved.currency_in),
        }),
      );
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <MonthBreakdown month={summary.data.current} />
      <SavingsCard
        summary={summary.data}
        sourceAccounts={sources}
        savingsAccountName={destination?.name ?? null}
        busy={record.isPending || sweep.isPending}
        error={error}
        onRecord={(from) => run(() => record.mutateAsync({ from_account_id: from }))}
        onSweep={(month, from) =>
          run(() => sweep.mutateAsync({ from_account_id: from, month }))
        }
      />
    </>
  );
}

export function PotCard({ o }: { o: DashboardOverview }) {
  const accounts = useAccounts();
  const add = useAddToPot();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  if (o.pot_source !== "amount" || !o.pot_usd) return null;
  const own = (accounts.data ?? []).filter((a) => a.is_owned && a.is_active);

  return (
    <AddToPotCard
      accounts={own}
      busy={add.isPending}
      error={error}
      pot={o.pot_usd}
      amount={o.pot_amount_usd ?? "0.00"}
      added={o.pot_added_usd ?? "0.00"}
      spent={o.pot_spent_usd ?? "0.00"}
      onAdd={async (body) => {
        setError(null);
        try {
          await add.mutateAsync(body);
          toast.success(t("planCards.pot.added_toast"));
          return true;
        } catch (err) {
          setError(errorMessage(err));
          return false;
        }
      }}
    />
  );
}
