import { forwardRef } from "react";
import type { InputHTMLAttributes } from "react";

import { useI18n } from "../i18n";
import { Input } from "./ui";

/** Normalize a partially-typed amount to a dot-decimal string. Mobile keyboards
 *  in a comma-decimal locale (pt-BR) only offer a comma key, so a typed "12,50"
 *  never matches the `12.50` the API and the validators expect. */
export function normalizeDecimalInput(raw: string): string {
  const s = raw.replace(/\s/g, "");
  if (s.includes(",") && s.includes(".")) {
    // e.g. "1.234,56" — dots group, the comma is the decimal separator
    return s.replace(/\./g, "").replace(",", ".");
  }
  return s.replace(",", ".");
}

/** How a dot-decimal value is shown: with a comma in a comma-decimal locale. */
export function displayDecimal(value: string, locale: string): string {
  return locale === "en" ? value : value.replace(".", ",");
}

/** Bank-app entry: the amount is built from cents, so no separator is ever
 *  typed. `digits` is everything the person keyed in ("1250"); the result is
 *  the API's dot-decimal string ("12.50"), or "" when nothing is left.
 *  Capped at 11 digits (999.999.999,99). */
export function centsToAmount(digits: string): string {
  const d = digits.replace(/\D/g, "").replace(/^0+/, "").slice(0, 11);
  if (!d) return "";
  const padded = d.padStart(3, "0");
  return `${padded.slice(0, -2)}.${padded.slice(-2)}`;
}

/** Apply one number-pad key ("0"–"9", "00", "⌫") to a "12.50" amount. */
export function pressCentsKey(current: string, key: string): string {
  const digits = current.replace(/\D/g, "");
  if (key === "⌫") return centsToAmount(digits.slice(0, -1));
  if (digits.replace(/^0+/, "").length + key.length > 11) return current;
  return centsToAmount(digits + key);
}

/** An `<Input>` for money / rate values: shows the decimal keypad and hands
 *  the form a dot-decimal value whatever was typed. Drop-in replacement for
 *  `<Input inputMode="decimal">` — works with a controlled value/onChange
 *  and with react-hook-form `register()`.
 *
 *  Controlled (a `value` prop): in pt-BR the field shows a comma ("12,50")
 *  while the form keeps "12.50". Uncontrolled (`register()`): the field itself
 *  holds the dot form, since the form reads it from the element. */
export const DecimalInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function DecimalInput({ onChange, value, ...props }, ref) {
  const { locale } = useI18n();
  const controlled = value !== undefined;
  return (
    <Input
      ref={ref}
      inputMode="decimal"
      {...(controlled ? { value: displayDecimal(String(value ?? ""), locale) } : {})}
      onChange={(e) => {
        const next = normalizeDecimalInput(e.target.value);
        if (next !== e.target.value) e.target.value = next;
        onChange?.(e);
      }}
      {...props}
    />
  );
});
