import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { namespaces } from "./messages";
import {
  DEFAULT_LOCALE,
  LOCALES,
  type Catalog,
  type Leaf,
  type Leaves,
  type Locale,
  type Plural,
} from "./types";

export type { Locale } from "./types";
export { LOCALES } from "./types";

type Namespaces = typeof namespaces;
/** Every translation key: "<namespace>.<path>". */
export type TKey = {
  [N in keyof Namespaces & string]: `${N}.${Leaves<Namespaces[N]["en"]>}`;
}[keyof Namespaces & string];

export type TParams = Record<string, string | number>;

const STORAGE_KEY = "sts.locale";

/* ------------------------------------------------------------ the locale */

let current: Locale = DEFAULT_LOCALE;
const listeners = new Set<() => void>();

/** Per-device choice, read synchronously so the first render is right. */
export function readLocale(): Locale {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    if (v && (LOCALES as string[]).includes(v)) return v as Locale;
  } catch {
    // storage blocked: default
  }
  return DEFAULT_LOCALE;
}

export function getLocale(): Locale {
  return current;
}

/** Switch the module-level locale (used by `t` and the formatters). */
export function setLocale(locale: Locale, persist = false) {
  current = locale;
  document.documentElement.lang = locale;
  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // ignore
    }
  }
  listeners.forEach((l) => l());
}

/* ---------------------------------------------------------- translation */

function lookup(locale: Locale, key: string): Leaf | undefined {
  const [ns, ...path] = key.split(".");
  const bundle = (namespaces as unknown as Record<string, Record<Locale, Catalog>>)[ns];
  let node: Leaf | Catalog | undefined = bundle?.[locale];
  for (const p of path) {
    if (node == null || typeof node === "string") return undefined;
    node = (node as Catalog)[p];
  }
  return node as Leaf | undefined;
}

function isPlural(v: unknown): v is Plural {
  return typeof v === "object" && v != null && "other" in v;
}

const pluralRules: Partial<Record<Locale, Intl.PluralRules>> = {};

function interpolate(s: string, params?: TParams): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, name: string) =>
    name in params ? String(params[name]) : m,
  );
}

/** Translate a key in the current locale. Plural leaves pick their form
 *  from `params.count`; `{name}` placeholders are filled from params. */
export function t(key: TKey, params?: TParams): string {
  const leaf = lookup(current, key) ?? lookup("en", key);
  if (leaf == null) return key;
  if (typeof leaf === "string") return interpolate(leaf, params);
  if (!isPlural(leaf)) return key;
  const count = Number(params?.count ?? 0);
  if (count === 0 && leaf.zero != null) return interpolate(leaf.zero, params);
  const rules = (pluralRules[current] ??= new Intl.PluralRules(current));
  const form = rules.select(count) === "one" ? leaf.one : leaf.other;
  return interpolate(form, params);
}

/** For strings that may or may not be keys (e.g. zod messages stored as
 *  keys): translate when it is a known key, otherwise return as-is. */
export function tMaybe(s: string | undefined | null): string {
  if (!s) return "";
  return lookup("en", s) != null ? t(s as TKey) : s;
}

/* ---------------------------------------------------------------- React */

interface I18nValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: typeof t;
}

const I18nContext = createContext<I18nValue | null>(null);

/** Provides the locale. Changing it remounts the subtree so every formatted
 *  number, date and memoised chart picks up the new locale. */
export function I18nProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: ReactNode;
}) {
  const [locale, setState] = useState(initialLocale);

  useEffect(() => {
    const on = () => setState(current);
    listeners.add(on);
    return () => {
      listeners.delete(on);
    };
  }, []);

  const change = useCallback((l: Locale) => setLocale(l, true), []);
  const value = useMemo(
    () => ({ locale, setLocale: change, t }),
    [locale, change],
  );

  return (
    <I18nContext.Provider value={value}>
      <Fragment key={locale}>{children}</Fragment>
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n outside I18nProvider");
  return ctx;
}

/** The translate function; re-renders the caller when the locale changes. */
export function useT(): typeof t {
  useI18n();
  return t;
}
