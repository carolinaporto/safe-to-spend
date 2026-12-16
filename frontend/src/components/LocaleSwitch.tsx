import styled from "styled-components";

import { LOCALES, useI18n, type Locale } from "../i18n";

const NAMES: Record<Locale, string> = { "pt-BR": "Português", en: "English" };

const Group = styled.div`
  display: inline-grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 2px;
  gap: 2px;
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.bg};
  width: 100%;
  max-width: 20rem;
`;

const Option = styled.label<{ $on: boolean }>`
  position: relative;
  display: grid;
  place-items: center;
  min-height: 2.25rem;
  padding: 0 ${({ theme }) => theme.space.md};
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  cursor: pointer;
  color: ${({ theme, $on }) => ($on ? theme.color.bg : theme.color.textMuted)};
  background: ${({ theme, $on }) => ($on ? theme.color.text : "transparent")};

  input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  &:has(input:focus-visible) {
    outline: 2px solid ${({ theme }) => theme.color.focusRing};
    outline-offset: 2px;
  }
`;

/** Idioma / Language — saved per device. Labels are in their own language
 *  so anyone can find theirs. */
export function LocaleSwitch() {
  const { locale, setLocale, t } = useI18n();
  return (
    <Group role="radiogroup" aria-label={t("common.languageHint")}>
      {LOCALES.map((l) => (
        <Option key={l} $on={locale === l} lang={l}>
          <input
            type="radio"
            name="locale"
            value={l}
            checked={locale === l}
            onChange={() => setLocale(l)}
          />
          {NAMES[l]}
        </Option>
      ))}
    </Group>
  );
}
