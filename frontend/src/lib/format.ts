// Display formatting in the UI locale (see i18n). Money is formatted from the
// API string directly — the digits never pass through a float — and Intl is
// only asked for the locale's separators and where the currency symbol goes.
// The currency is always the caller's (base / transaction currency); nothing
// here hardcodes a symbol.
import { getLocale } from "../i18n";

interface MoneyPattern {
  group: string;
  decimal: string;
  /** Text before / after the number, e.g. "R$ " / "" or "" / " €". */
  prefix: string;
  suffix: string;
}

const patterns = new Map<string, MoneyPattern>();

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

function moneyPattern(currency: string): MoneyPattern {
  const locale = getLocale();
  const key = `${locale}|${currency}`;
  const hit = patterns.get(key);
  if (hit) return hit;

  let group = ",";
  let decimal = ".";
  let prefix = `${currency} `;
  let suffix = "";
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
    }).formatToParts(12345.6);
    group = parts.find((p) => p.type === "group")?.value ?? group;
    decimal = parts.find((p) => p.type === "decimal")?.value ?? decimal;
    const firstNum = parts.findIndex((p) => p.type === "integer");
    const lastNum = parts.length - 1 - [...parts].reverse().findIndex((p) => p.type === "fraction");
    prefix = parts.slice(0, firstNum).map((p) => p.value).join("");
    suffix = parts.slice(lastNum + 1).map((p) => p.value).join("");
  } catch {
    // unknown currency code: "XYZ 1,234.56"
  }
  const pattern = { group, decimal, prefix, suffix };
  patterns.set(key, pattern);
  return pattern;
}

/** Group an unsigned integer string with the locale's separator. */
function groupDigits(whole: string, sep: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/** Format an API money string ("-1234.5") for display in the UI locale:
 *  pt-BR "−R$ 1.234,50", en "−R$1,234.50" / "$1,234.50". */
export function formatMoney(value: string, currency: string = baseCurrency): string {
  const negative = value.trim().startsWith("-");
  const [whole = "0", cents = "00"] = value.trim().replace(/^[-+]/, "").split(".");
  const p = moneyPattern(currency);
  const number = `${groupDigits(whole || "0", p.group)}${p.decimal}${cents.padEnd(2, "0").slice(0, 2)}`;
  return `${negative ? "−" : ""}${p.prefix}${number}${p.suffix}`;
}

/** The pieces of a formatted amount, for typographic treatment
 *  (small symbol and cents, big whole units). */
export function moneyParts(value: string, currency: string = baseCurrency) {
  const negative = value.trim().startsWith("-");
  const [whole = "0", cents = "00"] = value.trim().replace(/^[-+]/, "").split(".");
  const p = moneyPattern(currency);
  return {
    sign: negative ? "−" : "",
    prefix: p.prefix.trim(),
    suffix: p.suffix.trim(),
    whole: groupDigits(whole || "0", p.group),
    cents: `${p.decimal}${cents.padEnd(2, "0").slice(0, 2)}`,
  };
}

/** Money without the cents, for big headline figures. */
export function formatMoneyWhole(value: string, currency: string = baseCurrency): string {
  const negative = value.trim().startsWith("-");
  const [whole = "0"] = value.trim().replace(/^[-+]/, "").split(".");
  const p = moneyPattern(currency);
  return `${negative ? "−" : ""}${p.prefix}${groupDigits(whole || "0", p.group)}${p.suffix}`;
}

/** A plain decimal string ("8.87") in the locale's separators ("8,87").
 *  `places` rounds half-up to that many decimals ("0.19268500", 4 → "0,1927"),
 *  on the digits themselves, never through a float. */
export function formatDecimal(value: string, places?: number): string {
  const p = moneyPattern("USD");
  const negative = value.trim().startsWith("-");
  let [whole = "0", frac = ""] = value.trim().replace(/^[-+]/, "").split(".");
  if (places !== undefined && frac.length > places) {
    const roundUp = Number(frac[places]) >= 5;
    let digits = BigInt(`${whole}${frac.slice(0, places)}` || "0");
    if (roundUp) digits += 1n;
    const s = digits.toString().padStart(places + 1, "0");
    whole = s.slice(0, s.length - places) || "0";
    frac = places > 0 ? s.slice(s.length - places) : "";
  }
  return `${negative ? "−" : ""}${groupDigits(whole, p.group)}${frac ? p.decimal + frac : ""}`;
}

/** The locale's decimal separator ("," in pt-BR). */
export function decimalSeparator(): string {
  return moneyPattern("USD").decimal;
}

/** A calendar date from "YYYY-MM-DD…" as a UTC Date (no timezone drift). */
function utcDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dtf(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${getLocale()}|${JSON.stringify(opts)}`;
  let f = dateFormats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(getLocale(), { timeZone: "UTC", ...opts });
    dateFormats.set(key, f);
  }
  return f;
}

/** 16/12/2026 (pt-BR) · 12/16/2026 (en). */
export function formatDate(iso: string): string {
  return dtf({ day: "2-digit", month: "2-digit", year: "numeric" }).format(utcDate(iso));
}

/** "16 de dez." (pt-BR) · "Dec 16" (en). */
export function formatShortDate(iso: string): string {
  return dtf({ day: "numeric", month: "short" }).format(utcDate(iso));
}

/** "seg., 15 de dez." (pt-BR) · "Mon, Dec 15" (en): a day heading in lists. */
export function formatDayHeading(iso: string): string {
  return dtf({ weekday: "short", day: "numeric", month: "short" }).format(utcDate(iso));
}

/** "dez 26" (pt-BR) · "Dec 26" (en) — compact month for chart axes. */
export function shortMonth(iso: string): string {
  const d = utcDate(`${iso.slice(0, 7)}-01`);
  const month = dtf({ month: "short" }).format(d).replace(".", "");
  return `${month} ${iso.slice(2, 4)}`;
}

/** "dezembro de 2026" / "December 2026"; style "short" → "dez. de 2026" / "Dec 2026". */
export function formatMonth(month: string, style: "long" | "short" = "long"): string {
  return dtf({ month: style, year: "numeric" }).format(utcDate(`${month.slice(0, 7)}-01`));
}

/** "terça-feira, 16 de dezembro" / "Wednesday, December 16" for a local date. */
export function formatLongDay(date: Date = new Date()): string {
  return new Intl.DateTimeFormat(getLocale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

/** Date + time for timestamps ("16/12/2026 14:05"). */
export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(getLocale(), {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

/** For chart plotting ONLY. Never use the result for money arithmetic that
 *  gets sent back to the server — the backend owns all financial math. */
export function toPlotNumber(value: string): number {
  return Number.parseFloat(value);
}

/** Short axis label for charts ("US$ 1,2 mil", "$1.2K"). Display only. */
export function compactMoney(value: number, currency: string = baseCurrency): string {
  try {
    return new Intl.NumberFormat(getLocale(), {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: Math.abs(value) >= 10000 ? 0 : 1,
    }).format(value).replace("-", "−");
  } catch {
    return String(Math.round(value));
  }
}

/** @deprecated name kept for existing callers; use compactMoney. */
/** Axis tick text without the currency ("26 mil", "−8,5 mil", "1.2K"): the
 *  chart's title already says what it measures. Display only. */
export function compactNumber(value: number): string {
  return new Intl.NumberFormat(getLocale(), {
    notation: "compact",
    maximumFractionDigits: Math.abs(value) >= 10000 ? 0 : 1,
  })
    .format(value)
    .replace("-", "−");
}

export const compactUsd = (value: number) => compactMoney(value);

/** A date as YYYY-MM-DD on the device's own calendar. `toISOString()` is
 *  UTC, which is already tomorrow on a Brazilian evening (after 21h). */
export function localISODate(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** This month as YYYY-MM on the device's own calendar. */
export function localISOMonth(d: Date = new Date()): string {
  return localISODate(d).slice(0, 7);
}
