import type { Category, TransactionDirection } from "./types";

/** Categories in the order a picker should offer them: for money in, income
 *  categories first (and the reverse for money out), then the ones used most,
 *  then by name. Saves scrolling past rarely used ones every time. */
export function forPicking<C extends Category>(
  categories: readonly C[],
  direction?: TransactionDirection,
): C[] {
  const side = (c: C) =>
    direction === undefined
      ? 0
      : (c.nature === "income") === (direction === "in")
        ? 0
        : 1;
  return [...categories].sort(
    (a, b) =>
      side(a) - side(b) ||
      (b.use_count ?? 0) - (a.use_count ?? 0) ||
      a.name.localeCompare(b.name),
  );
}
