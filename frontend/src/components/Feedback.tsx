import { ChatCircleText } from "@phosphor-icons/react";
import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import styled from "styled-components";

import { useT } from "../i18n";
import { errorText } from "../i18n/errors";
import { useMe } from "../lib/access";
import { useFeedbackList, useSendFeedback } from "../lib/feedback";
import { useMeta } from "../lib/meta";
import { settingsPath } from "../lib/routes";
import { Sheet } from "./Sheet";
import { Button, ErrorText, FieldLabel, GhostButton, Muted, Stack } from "./ui";

const Trigger = styled.button`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  height: 2.25rem;
  padding: 0 ${({ theme }) => theme.space.sm};
  border: 1px solid ${({ theme }) => theme.color.borderSoft};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.color.surface};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.color.text};
    background: ${({ theme }) => theme.color.surfaceRaised};
  }

  /* Phone: icon only, the top bar is narrow. */
  @media (max-width: ${({ theme }) => theme.bp.md}) {
    span {
      display: none;
    }
  }
`;

const TextArea = styled.textarea`
  width: 100%;
  min-height: 8rem;
  resize: vertical;
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  background: ${({ theme }) => theme.color.bg};
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.md};
  color: ${({ theme }) => theme.color.text};
  font: inherit;

  &:focus {
    border-color: ${({ theme }) => theme.color.primary};
    outline: none;
  }
`;

const Small = styled(Muted)`
  font-size: ${({ theme }) => theme.fontSize.xs};
`;

const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.space.sm};
`;

/** The admin's own view of the sheet: how many messages are waiting. */
function AdminNote({ onGo }: { onGo: () => void }) {
  const t = useT();
  const list = useFeedbackList();
  const open = (list.data ?? []).filter((f) => !f.done_at).length;
  if (open === 0) return null;
  return (
    <Small>
      {t("feedback.adminOpen", { count: open })} ·{" "}
      <Link to={settingsPath("admin")} onClick={onGo}>
        {t("feedback.adminSee")}
      </Link>
    </Small>
  );
}

/** "Feedback" in the top bar: a short message that lands in the admin's
 *  list (Ajustes → Admin), with the page it was sent from. */
export function FeedbackButton() {
  const t = useT();
  const meta = useMeta();
  const me = useMe();
  const location = useLocation();
  const send = useSendFeedback();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  function close() {
    setOpen(false);
    setSent(false);
    send.reset();
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!message.trim()) return;
    try {
      await send.mutateAsync({
        message,
        page: `${location.pathname}${location.search}`,
      });
      setMessage("");
      setSent(true);
    } catch {
      // shown below
    }
  }

  return (
    <>
      <Trigger
        type="button"
        data-tour="feedback"
        aria-label={t("feedback.title")}
        onClick={() => setOpen(true)}
      >
        <ChatCircleText size={18} />
        <span>{t("feedback.button")}</span>
      </Trigger>
      <Sheet open={open} onClose={close} title={t("feedback.title")}>
        {sent ? (
          <Stack $gap="lg">
            <p>{t("feedback.sent")}</p>
            <Actions>
              <GhostButton type="button" onClick={() => setSent(false)}>
                {t("feedback.another")}
              </GhostButton>
              <Button type="button" onClick={close}>
                {t("tour.finish")}
              </Button>
            </Actions>
          </Stack>
        ) : (
          <form onSubmit={onSubmit}>
            <Stack $gap="md">
              <Muted>{t("feedback.intro")}</Muted>
              {me.data?.is_admin && <AdminNote onGo={close} />}
              <FieldLabel htmlFor="feedback-message">{t("feedback.label")}</FieldLabel>
              <TextArea
                id="feedback-message"
                value={message}
                maxLength={4000}
                placeholder={t("feedback.placeholder")}
                onChange={(e) => setMessage(e.target.value)}
              />
              <Small>{t("feedback.pageNote")}</Small>
              {send.isError && <ErrorText>{errorText(send.error)}</ErrorText>}
              <Actions>
                <Button
                  type="submit"
                  disabled={meta.demo_mode || send.isPending || !message.trim()}
                >
                  {send.isPending ? t("feedback.sending") : t("feedback.send")}
                </Button>
              </Actions>
            </Stack>
          </form>
        )}
      </Sheet>
    </>
  );
}
