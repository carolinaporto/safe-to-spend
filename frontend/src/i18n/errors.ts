// Backend `detail` strings are English. Map the ones we know to translated
// messages; anything else falls back to a translated message by HTTP status.
import { ApiError } from "../lib/api";
import { t, type TKey } from ".";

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
};

const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^password must be at least (\d+) characters/, (m) => t("errors.passwordMin", { min: m[1] })],
  [/^an invite can last at most (\d+) days/, (m) => t("errors.inviteMaxDays", { days: m[1] })],
  [/^could not parse: (.*)$/, (m) => t("errors.couldNotParse", { detail: m[1] })],
  [/^fx provider unavailable/, () => t("errors.fxUnavailable")],
  [/^no [a-z]{3}->[a-z]{3} rate on or before/, () => t("errors.noFxRate")],
];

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
