import { X } from "@phosphor-icons/react";
import { useEffect, useRef, type ReactNode } from "react";
import styled from "styled-components";

import { useT } from "../i18n";

const Dialog = styled.dialog`
  /* Phone: a bottom sheet. Desktop: a centred panel. */
  margin: auto auto 0;
  width: 100%;
  max-width: 100%;
  max-height: calc(100dvh - 2.5rem);
  border: 0;
  border-radius: ${({ theme }) => `${theme.radius.lg} ${theme.radius.lg} 0 0`};
  background: ${({ theme }) => theme.color.surface};
  color: ${({ theme }) => theme.color.text};
  box-shadow: ${({ theme }) => theme.shadow.lg};
  padding: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;

  &:not([open]) {
    display: none;
  }

  &::backdrop {
    background: ${({ theme }) => theme.color.scrim};
  }

  &[open] {
    animation: sheet-in 180ms ease-out;
  }

  @keyframes sheet-in {
    from {
      transform: translateY(1.5rem);
      opacity: 0;
    }
  }

  @media (min-width: ${({ theme }) => theme.bp.md}) {
    margin: auto;
    max-width: 30rem;
    max-height: calc(100dvh - 4rem);
    border-radius: ${({ theme }) => theme.radius.lg};
    border: 1px solid ${({ theme }) => theme.color.borderSoft};
  }
`;

const Head = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => `${theme.space.md} ${theme.space.lg}`};
  border-bottom: 1px solid ${({ theme }) => theme.color.borderSoft};

  &::before {
    /* grab handle on phones */
    content: "";
    position: absolute;
    left: 50%;
    top: 0.4rem;
    width: 2.5rem;
    height: 0.25rem;
    border-radius: 2px;
    transform: translateX(-50%);
    background: ${({ theme }) => theme.color.border};
    opacity: 0.6;

    @media (min-width: ${({ theme }) => theme.bp.md}) {
      display: none;
    }
  }
`;

const Title = styled.h2`
  font-size: ${({ theme }) => theme.fontSize.md};
  font-weight: ${({ theme }) => theme.fontWeight.black};
  text-transform: uppercase;
  letter-spacing: -0.005em;
`;

const Close = styled.button`
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border: 0;
  background: none;
  border-radius: ${({ theme }) => theme.radius.md};
  color: ${({ theme }) => theme.color.textMuted};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.color.surfaceRaised};
    color: ${({ theme }) => theme.color.text};
  }
`;

const Body = styled.div`
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: ${({ theme }) => theme.space.lg};
  padding-bottom: calc(${({ theme }) => theme.space.lg} + env(safe-area-inset-bottom));
`;

/** Modal sheet on the native <dialog>: focus trap, Esc and an inert page
 *  come for free. Clicking the backdrop closes it. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useT();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <Dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-label={typeof title === "string" ? title : undefined}
    >
      <Head>
        <Title>{title}</Title>
        <Close type="button" onClick={onClose} aria-label={t("common.close")}>
          <X size={20} />
        </Close>
      </Head>
      <Body>{open && children}</Body>
    </Dialog>
  );
}
