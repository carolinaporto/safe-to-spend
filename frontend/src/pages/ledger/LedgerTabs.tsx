import { useRef, type KeyboardEvent } from "react";
import styled from "styled-components";

import { useT, type TKey } from "../../i18n";
import { LEDGER_TABS, type LedgerTab } from "../../lib/routes";

const LABEL: Record<LedgerTab, TKey> = {
  all: "transactions.ledger.tabs.all",
  income: "transactions.ledger.tabs.income",
  transfers: "transactions.ledger.tabs.transfers",
  people: "transactions.ledger.tabs.people",
  review: "transactions.ledger.tabs.review",
};

const SHORT: Record<LedgerTab, TKey> = {
  all: "transactions.ledger.tabsShort.all",
  income: "transactions.ledger.tabsShort.income",
  transfers: "transactions.ledger.tabsShort.transfers",
  people: "transactions.ledger.tabsShort.people",
  review: "transactions.ledger.tabsShort.review",
};

export const tabId = (tab: LedgerTab) => `ledger-tab-${tab}`;
export const panelId = (tab: LedgerTab) => `ledger-panel-${tab}`;

/** Missing or unknown `?tab=` → "all". */
export function parseLedgerTab(value: string | null): LedgerTab {
  return (LEDGER_TABS as string[]).includes(value ?? "")
    ? (value as LedgerTab)
    : "all";
}

const List = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.space.xs};
  border-bottom: 1px solid ${({ theme }) => theme.color.border};
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;

  &::-webkit-scrollbar {
    display: none;
  }

  /* Phone: five equal columns, short labels, no sideways scrolling. */
  @media (max-width: 47.99em) {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0;
    overflow: visible;
  }
`;

// Only one of the two labels is rendered (display: none hides the other
// from assistive tech too), so the accessible name matches what's visible.
const Full = styled.span`
  @media (max-width: 47.99em) {
    display: none;
  }
`;

const Short = styled.span`
  display: none;

  @media (max-width: 47.99em) {
    display: inline;
  }
`;

const Tab = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  flex: none;
  min-height: 2.75rem;
  padding: ${({ theme }) => `${theme.space.xs} ${theme.space.md}`};
  border: 0;
  border-bottom: 2px solid
    ${({ theme, $active }) => ($active ? theme.color.primary : "transparent")};
  margin-bottom: -1px;
  background: none;
  color: ${({ theme, $active }) =>
    $active ? theme.color.text : theme.color.textMuted};
  font: inherit;
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme, $active }) =>
    $active ? theme.fontWeight.bold : theme.fontWeight.semibold};
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.color.text};
  }

  @media (max-width: 47.99em) {
    justify-content: center;
    gap: 0.2rem;
    min-width: 0;
    padding: ${({ theme }) => `${theme.space.xs} 0.125rem`};
    font-size: ${({ theme }) => theme.fontSize.xs};
  }
`;

const Count = styled.span<{ $on: boolean }>`
  min-width: 1.5em;
  padding: 0 ${({ theme }) => theme.space.xs};
  border-radius: ${({ theme }) => theme.radius.sm};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  font-variant-numeric: tabular-nums;
  text-align: center;
  background: ${({ theme, $on }) =>
    $on ? theme.color.warningFill : theme.color.surfaceRaised};
  color: ${({ theme, $on }) =>
    $on ? theme.color.onWarning : theme.color.textMuted};
`;

/** Read by screen readers, invisible on screen. */
export const VisuallyHidden = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
`;

/**
 * ARIA tablist for the Lançamentos sections. Automatic activation: arrow
 * keys / Home / End move focus and select; only the active tab is in the
 * tab order.
 */
export function LedgerTabs({
  active,
  onSelect,
  reviewCount,
}: {
  active: LedgerTab;
  onSelect: (tab: LedgerTab) => void;
  reviewCount?: number;
}) {
  const t = useT();
  const refs = useRef<Partial<Record<LedgerTab, HTMLButtonElement | null>>>({});

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = LEDGER_TABS.indexOf(active);
    const last = LEDGER_TABS.length - 1;
    const next =
      e.key === "ArrowRight"
        ? (i + 1) % LEDGER_TABS.length
        : e.key === "ArrowLeft"
          ? (i - 1 + LEDGER_TABS.length) % LEDGER_TABS.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    const tab = LEDGER_TABS[next];
    onSelect(tab);
    refs.current[tab]?.focus();
  }

  return (
    <List
      role="tablist"
      aria-label={t("transactions.ledger.tabsLabel")}
      onKeyDown={onKeyDown}
    >
      {LEDGER_TABS.map((tab) => {
        const selected = tab === active;
        const count = tab === "review" ? reviewCount : undefined;
        return (
          <Tab
            key={tab}
            ref={(el) => {
              refs.current[tab] = el;
            }}
            type="button"
            role="tab"
            id={tabId(tab)}
            aria-selected={selected}
            aria-controls={panelId(tab)}
            tabIndex={selected ? 0 : -1}
            $active={selected}
            data-tour={tab === "review" ? "review-tab" : undefined}
            onClick={() => onSelect(tab)}
          >
            <Full>{t(LABEL[tab])}</Full>
            <Short>{t(SHORT[tab])}</Short>
            {count !== undefined && count > 0 && (
              <>
                <Count $on aria-hidden="true">
                  {count}
                </Count>
                <VisuallyHidden>
                  {", "}
                  {t("transactions.ledger.reviewCount", { count })}
                </VisuallyHidden>
              </>
            )}
          </Tab>
        );
      })}
    </List>
  );
}
