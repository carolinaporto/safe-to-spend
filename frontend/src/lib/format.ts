const SYMBOL: Record<string, string> = { USD: "$", BRL: "R$" };

// The signed-in user's base currency: every amount the API reports in the
// base currency (the `_usd` fields) is formatted with it. Set once the plan
// has loaded (see app/PlanGate).
let baseCurrency = "USD";

export function setBaseCurrency(currency: string): void {
  baseCurrency = currency;
}

export function getBaseCurrency(): string {
  return baseCurrency;
}

/** Format an API money string for display; `currency` defaults to the
 *  user's base currency. Operates on the string directly —
 *  never Number()/Intl.NumberFormat — so the exact cents from the server are
 *  preserved (no float touches a monetary value). Adds a grouping separator
 *  and a currency symbol only. */
export function formatMoney(value: string, currency: string = baseCurrency): string {
  const negative = value.trim().startsWith("-");
  const [whole, cents = "00"] = value.replace("-", "").split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const symbol = SYMBOL[currency] ?? `${currency} `;
  return `${negative ? "−" : ""}${symbol}${grouped}.${cents.padEnd(2, "0").slice(0, 2)}`;
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** For chart plotting ONLY. Never use the result for money arithmetic that
 *  gets sent back to the server — the backend owns all financial math. */
export function toPlotNumber(value: string): number {
  return Number.parseFloat(value);
}

export function shortMonth(iso: string): string {
  const [y, m] = iso.slice(0, 7).split("-");
  const names = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${names[Number(m) - 1]} ${y.slice(2)}`;
}

/** Short axis label for charts ("$1.2k", "−R$800") in the base currency.
 *  Display only — never used for anything but tick text. */
export function compactUsd(value: number): string {
  const sign = value < 0 ? "−" : "";
  const symbol = SYMBOL[baseCurrency] ?? "";
  const abs = Math.abs(value);
  if (abs >= 1000) {
    const k = abs / 1000;
    return `${sign}${symbol}${k >= 10 ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, "")}k`;
  }
  return `${sign}${symbol}${abs.toFixed(0)}`;
}

/** Money without the cents, for big headline figures ("$23,773"). Works on
 *  the API string, like formatMoney. */
export function formatMoneyWhole(
  value: string,
  currency: string = baseCurrency,
): string {
  return formatMoney(value, currency).replace(/\.\d{2}$/, "");
}

export function formatShortDate(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split("-");
  const names = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${names[Number(m) - 1]} ${Number(d)}`;
}
