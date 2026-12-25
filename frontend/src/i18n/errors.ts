// Backend `detail` strings are English. Map the ones we know to translated
// messages; anything else falls back to a translated message by HTTP status.
import { ApiError } from "../lib/api";
import { formatMonth } from "../lib/format";
import { t, tMaybe, type TKey } from ".";

const EXACT: Record<string, TKey> = {
  "incorrect email or password": "errors.wrongLogin",
  "login is temporarily locked. try again later": "errors.loginLocked",
  "current password is incorrect": "errors.wrongCurrentPassword",
  "this action is disabled in the demo": "errors.demoDisabled",
  "invalid or expired token": "errors.invalidToken",
  "not found": "errors.notFound",
  "account not found": "errors.accountNotFound",
  "category not found": "errors.categoryNotFound",
  "person not found": "errors.personNotFound",
  "rule not found": "errors.ruleNotFound",
  "transaction not found": "errors.transactionNotFound",
  "transfer not found": "errors.transferNotFound",
  "unknown account_id": "errors.unknownAccount",
  "unknown category_id": "errors.unknownCategory",
  "account has transactions; deactivate it instead": "errors.accountHasTransactions",
  "category has sub-categories": "errors.categoryHasChildren",
  "category is used by transactions; archive it instead": "errors.categoryInUse",
  "that parent would create a category loop": "errors.categoryLoop",
  "file too large (5 mb max)": "errors.fileTooLarge",
  "no budget to copy from the previous month": "errors.noBudgetToCopy",
  "a user with this email already exists": "errors.userExists",
  "this link is not valid": "errors.linkInvalid",
  "this link has already been used": "errors.linkUsed",
  "this link has expired": "errors.linkExpired",
  "this link has been revoked": "errors.linkRevoked",
  "this invite is for a different email address": "errors.inviteOtherEmail",
  "an account with this email already exists": "errors.emailTaken",
  "already used": "errors.alreadyUsed",
  "already expired": "errors.alreadyExpired",
  "already revoked": "errors.alreadyRevoked",
  "password must be at most 72 bytes": "errors.passwordMax",
  "password can't be only spaces": "errors.passwordSpaces",
  "enter a valid email address": "errors.emailInvalid",
  "name is required": "errors.nameRequired",
  "your base currency can't change once you've recorded transactions or budgets: their amounts were already converted on their own dates": "errors.baseCurrencyLocked",
  "only available in the monthly budget mode": "errors.monthlyOnly",
  "choose where your savings go first (settings → plan)": "errors.chooseSavingsFirst",
  "unknown account": "errors.unknownAccountGeneric",
  "move money from one of your own accounts": "errors.moveFromOwn",
  "that month isn't part of your plan": "errors.monthNotInPlan",
  "this month's savings are already recorded": "errors.savingsAlreadyRecorded",
  "no savings planned for this month": "errors.noSavingsPlanned",
  "a month's leftover can be swept once the month is over": "errors.sweepAfterMonth",
  "that month's leftover rolled over into the next month": "errors.leftoverRolledOver",
  "already swept": "errors.alreadySwept",
  "nothing was left that month": "errors.nothingLeft",
  "unknown savings account": "errors.unknownSavingsAccount",
  "savings must go to one of your own accounts, not a card": "errors.savingsNotCard",
  "the end date must be after the start date": "errors.endAfterStart",
  "how much is in the pot?": "errors.potAmountMissing",
  "how much do you receive per month?": "errors.monthlyIncomeMissing",
  "choose the account your savings go to": "errors.chooseSavingsAccount",
  "adding to the pot is for a pot with a stated amount; with a pot made of your account balances, income already counts": "errors.potIsBalances",
  "add money into one of your own accounts": "errors.addIntoOwn",
  "only income can be added to the pot": "errors.onlyIncomeToPot",
  "wise refused the token": "errors.wiseRefused",
  "wise is unavailable": "errors.wiseUnavailable",
  "wise is not connected": "errors.wiseNotConnected",
  "reconnect wise: the saved token is unusable": "errors.wiseReconnect",
  "bank connections are not set up on this server": "errors.connectionsOff",
};

const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^password must be at least (\d+) characters/, (m) => t("errors.passwordMin", { min: m[1] })],
  [/^an invite can last at most (\d+) days/, (m) => t("errors.inviteMaxDays", { days: m[1] })],
  [/^could not parse: (.*)$/, (m) => t("errors.couldNotParse", { detail: m[1] })],
  [
    /^this transfer records (your savings|the leftover) for ([a-z]+) (\d{4})/,
    (m) =>
      t("errors.savingsTransferLocked", {
        what: t(/savings/i.test(m[1]) ? "errors.yourSavings" : "errors.theLeftover"),
        month: monthFromEnglish(m[2], m[3]),
      }),
  ],
  [/^since must be within the last (\d+) days/, (m) => t("errors.sinceTooFar", { days: m[1] })],
  [/^fx provider unavailable/, () => t("errors.fxUnavailable")],
  [/^no [a-z]{3}->[a-z]{3} rate on or before/, () => t("errors.noFxRate")],
];

const EN_MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

/** "December", "2026" (from a backend message) → the month in the UI locale. */
function monthFromEnglish(name: string, year: string): string {
  const i = EN_MONTHS.indexOf(name.toLowerCase());
  return i < 0 ? `${name} ${year}` : formatMonth(`${year}-${String(i + 1).padStart(2, "0")}`);
}

function byStatus(status: number): string {
  if (status === 0) return t("errors.network");
  if (status === 401) return t("errors.unauthorized");
  if (status === 403) return t("errors.forbidden");
  if (status === 404) return t("errors.notFound");
  if (status === 409) return t("errors.conflict");
  if (status === 410) return t("errors.gone");
  if (status === 422) return t("errors.invalid");
  if (status === 429) return t("errors.tooMany");
  if (status >= 500) return t("errors.server");
  return t("errors.badRequest");
}

/** A translated, user-facing message for any error. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 0) return t("errors.network");
    // a 422 may join several messages with spaces; translate the first known
    const text = (err.message || "").trim();
    const norm = text.toLowerCase().replace(/\.$/, "");
    const exact = EXACT[norm];
    if (exact) return t(exact);
    for (const [re, fn] of PATTERNS) {
      const m = norm.match(re);
      if (m) return fn(text.match(new RegExp(re.source, "i")) ?? m);
    }
    return byStatus(err.status);
  }
  return t("errors.generic");
}

/** An error kept in component state: the raw thrown value (translated when
 *  shown), a message key, or a key with params. Storing these instead of a
 *  finished sentence lets the message follow a language switch. */
export type UiError =
  | unknown
  | TKey
  | { key: TKey; params?: Record<string, string | number> };

/** The text for a UiError in the current language ("" for none). */
export function errorText(e: UiError): string {
  if (e == null || e === false) return "";
  if (typeof e === "string") return tMaybe(e);
  if (typeof e === "object" && e !== null && "key" in e && !(e instanceof Error)) {
    const { key, params } = e as { key: TKey; params?: Record<string, string | number> };
    return t(key, params);
  }
  return errorMessage(e);
}
