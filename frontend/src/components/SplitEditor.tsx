import styled from "styled-components";

import { useT } from "../i18n";
import { decimalSeparator, formatMoney, getBaseCurrency } from "../lib/format";
import type { Person } from "../lib/types";
import { normalizeDecimalInput } from "./DecimalInput";
import { Input, Muted } from "./ui";

/** person_id -> that person's slice of an expense I paid. */
export type Split = Record<number, { amount: string; settled: boolean }>;

const Box = styled.div`
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.md};
  padding: ${({ theme }) => theme.space.md};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
`;

const Head = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
`;

export const SplitLink = styled.button`
  border: none;
  background: none;
  padding: 0;
  color: ${({ theme }) => theme.color.primary};
  font-size: ${({ theme }) => theme.fontSize.sm};
  cursor: pointer;
  text-align: left;
`;

const PersonRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 6rem;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs} ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.sm};

  label {
    display: flex;
    align-items: center;
    gap: ${({ theme }) => theme.space.sm};
    min-width: 0;
  }
`;

const Paid = styled.label`
  grid-column: 1 / -1;
  color: ${({ theme }) => theme.color.textMuted};
`;

const Mine = styled.div<{ $bad: boolean }>`
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme, $bad }) =>
    $bad ? theme.color.danger : theme.color.text};
`;

function num(v: string): number {
  return Number.parseFloat(v || "0") || 0;
}

/**
 * Who shares an expense I paid, and how much of it is theirs. A slice can be
 * marked as already paid back, for when the money came in as its own row.
 */
export function SplitEditor({
  total,
  people,
  value,
  onChange,
}: {
  /** The expense in the base currency. */
  total: number;
  people: Person[];
  value: Split;
  onChange: (next: Split) => void;
}) {
  const t = useT();
  const others = people.filter((p) => p.role !== "me");
  const ids = Object.keys(value).map(Number);
  const mine = total - ids.reduce((s, id) => s + num(value[id].amount), 0);

  function toggle(id: number, on: boolean) {
    const next = { ...value };
    if (on) next[id] = { amount: "", settled: false };
    else delete next[id];
    onChange(next);
  }

  function splitEvenly() {
    if (!ids.length || !total) return;
    const per = (total / (ids.length + 1)).toFixed(2);
    onChange(
      Object.fromEntries(ids.map((id) => [id, { ...value[id], amount: per }])),
    );
  }

  return (
    <Box>
      <Head>
        <span>
          {t("transactions.split.heading", { currency: getBaseCurrency() })}
        </span>
        {ids.length > 0 && (
          <SplitLink type="button" onClick={splitEvenly}>
            {t("add.splitEvenly")}
          </SplitLink>
        )}
      </Head>
      {others.length === 0 && <Muted>{t("add.addRoommates")}</Muted>}
      {others.map((p) => {
        const row = value[p.id];
        return (
          <PersonRow key={p.id}>
            <label>
              <input
                type="checkbox"
                checked={row != null}
                onChange={(e) => toggle(p.id, e.target.checked)}
              />
              <span>{p.name}</span>
            </label>
            <Input
              inputMode="decimal"
              aria-label={t("add.personShare", { person: p.name })}
              placeholder={`0${decimalSeparator()}00`}
              disabled={row == null}
              value={row?.amount ?? ""}
              onChange={(e) =>
                onChange({
                  ...value,
                  [p.id]: {
                    settled: row?.settled ?? false,
                    amount: normalizeDecimalInput(e.target.value),
                  },
                })
              }
            />
            {row != null && (
              <Paid>
                <input
                  type="checkbox"
                  checked={row.settled}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      [p.id]: { ...row, settled: e.target.checked },
                    })
                  }
                />
                <span>{t("transactions.split.paidBack")}</span>
              </Paid>
            )}
          </PersonRow>
        );
      })}
      <Mine $bad={mine < -0.001}>
        {t("add.yourShare", { amount: formatMoney(mine.toFixed(2)) })}
      </Mine>
    </Box>
  );
}
