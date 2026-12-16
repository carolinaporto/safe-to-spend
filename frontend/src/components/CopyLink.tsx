import { Copy } from "@phosphor-icons/react";
import styled from "styled-components";

import { useT } from "../i18n";
import { useToast } from "./Toast";
import { Button, FieldLabel, Input, Muted } from "./ui";

const Box = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
  padding: ${({ theme }) => theme.space.md};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surfaceRaised};
`;

const Line = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.space.sm};
  min-width: 0;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    flex-direction: column;
  }
`;

const Hint = styled(Muted)`
  font-size: ${({ theme }) => theme.fontSize.xs};
`;

const LinkInput = styled(Input)`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

/** A freshly created link, shown once with a copy button. The API only
 *  keeps the token's hash, so it can't be shown again later. */
export function CopyLink({ label, url }: { label: string; url: string }) {
  const toast = useToast();
  const t = useT();

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("admin.copied"));
    } catch {
      toast.error(t("admin.copyFailed"));
    }
  }

  return (
    <Box>
      <FieldLabel as="span">{label}</FieldLabel>
      <Line>
        <LinkInput
          readOnly
          value={url}
          aria-label={label}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button type="button" onClick={copy}>
          <Copy size={18} />
          {t("common.copy")}
        </Button>
      </Line>
      <Hint>{t("admin.shownOnce")}</Hint>
    </Box>
  );
}
