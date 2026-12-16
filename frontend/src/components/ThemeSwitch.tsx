import { Desktop, Moon, Sun } from "@phosphor-icons/react";
import styled from "styled-components";

import { useT, type TKey } from "../i18n";
import { useThemeMode, type ThemePreference } from "../lib/themeMode";

const Group = styled.div<{ $compact: boolean }>`
  display: inline-grid;
  grid-template-columns: repeat(3, auto);
  padding: 2px;
  gap: 2px;
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.bg};
  width: ${({ $compact }) => ($compact ? "100%" : "auto")};
`;

const Option = styled.label<{ $on: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.space.xs};
  min-height: 2.25rem;
  padding: 0 ${({ theme }) => theme.space.md};
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  cursor: pointer;
  color: ${({ theme, $on }) => ($on ? theme.color.bg : theme.color.textMuted)};
  background: ${({ theme, $on }) => ($on ? theme.color.text : "transparent")};
  transition: background ${({ theme }) => theme.transition.fast};

  input {
    position: absolute;
    opacity: 0;
    inset: 0;
    cursor: pointer;
  }

  &:has(input:focus-visible) {
    outline: 2px solid ${({ theme }) => theme.color.focusRing};
    outline-offset: 2px;
  }
`;

const OPTIONS: { value: ThemePreference; label: TKey; icon: typeof Sun }[] = [
  { value: "system", label: "common.themeSystem", icon: Desktop },
  { value: "light", label: "common.themeLight", icon: Sun },
  { value: "dark", label: "common.themeDark", icon: Moon },
];

/** Light / Dark / System, saved per device. */
export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const { preference, setPreference } = useThemeMode();
  const t = useT();
  return (
    <Group role="radiogroup" aria-label={t("common.theme")} $compact={compact}>
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <Option key={value} $on={preference === value}>
          <input
            type="radio"
            name="theme-preference"
            value={value}
            checked={preference === value}
            onChange={() => setPreference(value)}
          />
          <Icon size={16} aria-hidden />
          {t(label)}
        </Option>
      ))}
    </Group>
  );
}
