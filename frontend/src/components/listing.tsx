// Pieces shared by the list sections in Settings (accounts, recurring,
// merchant rules, categories, people): quiet row actions, an add/edit
// panel that opens on demand, and the slot that puts a section's main
// action beside its heading.

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styled from "styled-components";

import { Td, Th } from "./ui";

/* Settings puts a slot next to the section heading; a section's main
 * action ("New account") goes there. Without the slot (onboarding) it
 * stays above the list. */
export const HeaderSlot = createContext<HTMLElement | null>(null);

export function HeaderAction({ children }: { children: ReactNode }) {
  const slot = useContext(HeaderSlot);
  return slot ? createPortal(children, slot) : <Toolbar>{children}</Toolbar>;
}

/* ----------------------------------------------------- list sections */

/* Above a list: an optional note on the left, the "New …" button right. */
export const Toolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.space.md};
  flex-wrap: wrap;
`;

/* Quiet row actions: just the icon, a tint on hover. */
export const IconButton = styled.button<{ $danger?: boolean }>`
  display: inline-grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  flex: none;
  border: none;
  border-radius: ${({ theme }) => theme.radius.md};
  background: transparent;
  color: ${({ theme }) => theme.color.textMuted};
  cursor: pointer;
  transition: background ${({ theme }) => theme.transition.fast},
    color ${({ theme }) => theme.transition.fast};

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.color.surfaceRaised};
    color: ${({ theme, $danger }) =>
      $danger ? theme.color.danger : theme.color.text};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

export const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.space.xxs};
`;

/* Name on top, the detail under it. */
export const Primary = styled.span`
  display: block;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  font-size: ${({ theme }) => theme.fontSize.md};
`;

export const Secondary = styled.span`
  display: block;
  margin-top: 1px;
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

export const Check = styled.input`
  width: 1.125rem;
  height: 1.125rem;
  accent-color: ${({ theme }) => theme.color.primary};
  cursor: pointer;
`;

/* Columns that give way on a phone. */
export const WideTh = styled(Th)`
  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    display: none;
  }
`;

export const WideTd = styled(Td)`
  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    display: none;
  }
`;

export const PhoneOnly = styled(Secondary)`
  display: none;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    display: block;
  }
`;

export const Dimmed = styled.tr<{ $off: boolean }>`
  opacity: ${({ $off }) => ($off ? 0.55 : 1)};
`;

/* The add / edit form, only while it's open. */
export const FormPanel = styled.form`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: ${({ theme }) => theme.space.md};
  align-items: end;
  padding: ${({ theme }) => theme.space.lg};
  background: ${({ theme }) => theme.color.bg};
  border: 1px solid ${({ theme }) => theme.color.borderSoft};
  border-radius: ${({ theme }) => theme.radius.lg};
`;

export const FormHead = styled.div`
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.md};

  h3 {
    font-size: ${({ theme }) => theme.fontSize.md};
    font-weight: ${({ theme }) => theme.fontWeight.bold};
  }
`;

export const FormFoot = styled.div`
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  flex-wrap: wrap;

  p {
    flex: 1 1 18rem;
    font-size: ${({ theme }) => theme.fontSize.xs};
    color: ${({ theme }) => theme.color.textMuted};
  }
`;

/* A heading inside a settings section: sentence case, clearly above the
 * field labels. */
export const SubTitle = styled.h3`
  font-size: ${({ theme }) => theme.fontSize.lg};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.color.text};
`;
