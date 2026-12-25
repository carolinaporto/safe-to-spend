// Where things live after the navigation merge. Kept in one place so links
// (Início's Atenção, the add menu, redirects from old URLs) agree.

export type LedgerTab = "all" | "income" | "transfers" | "people" | "review";
export const LEDGER_TABS: LedgerTab[] = ["all", "income", "transfers", "people", "review"];

export type SettingsSection =
  | "plan"
  | "accounts"
  | "connections"
  | "recurring"
  | "categories"
  | "rules"
  | "people"
  | "appearance"
  | "access"
  | "admin";

/** /transactions?tab=…; `extra` adds e.g. { new: "transfer" } or { import: "1" }. */
export function ledgerPath(tab: LedgerTab = "all", extra: Record<string, string> = {}): string {
  const q = new URLSearchParams(tab === "all" ? extra : { tab, ...extra });
  const s = q.toString();
  return s ? `/transactions?${s}` : "/transactions";
}

/** /settings?section=… (no section = the section list on phones, Plano on desktop). */
export function settingsPath(section?: SettingsSection): string {
  return section ? `/settings?section=${section}` : "/settings";
}
