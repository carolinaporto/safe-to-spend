/** A count-dependent string. `zero` is optional and wins for count === 0
 *  (Portuguese "one" also covers 0, which reads badly: "0 transação"). */
export interface Plural {
  zero?: string;
  one: string;
  other: string;
}

export type Leaf = string | Plural;

export interface Catalog {
  [key: string]: Leaf | Catalog;
}

/** Same keys as T, every leaf widened to string / Plural. A translation must
 *  have exactly this shape, so a missing key is a type error. */
export type Shape<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends Plural
      ? Plural
      : Shape<T[K]>;
};

/** "a" | "b.c" | … — every leaf path of a catalog. */
export type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string | Plural
    ? `${P}${K}`
    : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

export type Locale = "pt-BR" | "en";
export const LOCALES: Locale[] = ["pt-BR", "en"];
export const DEFAULT_LOCALE: Locale = "pt-BR";

/** One namespace: English is the source of truth for the key set; the
 *  Brazilian Portuguese catalog must match it key for key. */
export function defineNs<const T extends Catalog>(n: {
  en: T;
  "pt-BR": Shape<T>;
}) {
  return n;
}
