import { useState, type FormEvent } from "react";
import styled from "styled-components";

import { CopyLink } from "../components/CopyLink";
import { useToast } from "../components/Toast";
import {
  Badge,
  Button,
  Card,
  ErrorText,
  Field,
  FieldLabel,
  FormGrid,
  Input,
  Muted,
  PageTitle,
  Select,
  Stack,
  Table,
  TableScroll,
  Td,
  Th,
} from "../components/ui";
import { SubTitle } from "../components/listing";
import {
  linkUrl,
  type LinkStatus,
  useAdminUsers,
  useCreateInvite,
  useCreatePasswordReset,
  useInvites,
  usePasswordResets,
  useRevokeInvite,
  useRevokePasswordReset,
} from "../lib/access";
import { useT } from "../i18n";
import { errorText, type UiError } from "../i18n/errors";
import { useFeedbackList, useMarkFeedback } from "../lib/feedback";
import { formatDate, formatDateTime } from "../lib/format";
import { useMeta } from "../lib/meta";

const Section = styled(Card)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
`;

// pending = still open (plain), used = done (success), expired/revoked = dead.
const StatusBadge = styled(Badge)<{ $status: LinkStatus }>`
  color: ${({ theme, $status }) =>
    $status === "pending"
      ? theme.color.text
      : $status === "used"
        ? theme.color.success
        : theme.color.textMuted};
`;

const TextButton = styled.button<{ $danger?: boolean }>`
  background: none;
  border: none;
  padding: ${({ theme }) => `${theme.space.xs} 0`};
  cursor: pointer;
  font-size: ${({ theme }) => theme.fontSize.sm};
  white-space: nowrap;
  color: ${({ theme, $danger }) =>
    $danger ? theme.color.danger : theme.color.primary};

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;

const Small = styled.span`
  display: block;
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.xs};
`;

const EXPIRY_CHOICES = [1, 3, 7, 14, 30];

const when = formatDateTime;

function UsersSection({ disabled }: { disabled: boolean }) {
  const users = useAdminUsers();
  const createReset = useCreatePasswordReset();
  const toast = useToast();
  const t = useT();
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);

  async function issueReset(id: number, email: string) {
    if (
      !window.confirm(t("admin.confirmReset", { email }))
    )
      return;
    try {
      const res = await createReset.mutateAsync(id);
      setLink({ email, url: linkUrl(res.path) });
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <Section>
      <SubTitle>{t("admin.users")}</SubTitle>
      {link && (
        <CopyLink
          label={t("admin.resetLinkFor", { email: link.email })}
          url={link.url}
        />
      )}
      {users.isError ? (
        <ErrorText>{errorText(users.error)}</ErrorText>
      ) : (
        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>{t("admin.name")}</Th>
                <Th>{t("admin.email")}</Th>
                <Th>{t("admin.joined")}</Th>
                <Th $align="right">{t("admin.password")}</Th>
              </tr>
            </thead>
            <tbody>
              {(users.data ?? []).map((u) => (
                <tr key={u.id}>
                  <Td>
                    {u.name || "—"}
                    {u.is_admin && <Small>{t("admin.adminTag")}</Small>}
                  </Td>
                  <Td>{u.email}</Td>
                  <Td>{formatDate(u.created_at)}</Td>
                  <Td $align="right">
                    <TextButton
                      type="button"
                      disabled={disabled || createReset.isPending}
                      onClick={() => issueReset(u.id, u.email)}
                    >
                      {t("admin.resetLink")}
                    </TextButton>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </Section>
  );
}

function InvitesSection({ disabled }: { disabled: boolean }) {
  const invites = useInvites();
  const create = useCreateInvite();
  const revoke = useRevokeInvite();
  const toast = useToast();
  const t = useT();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [days, setDays] = useState(7);
  const [error, setError] = useState<UiError>(null);
  const [link, setLink] = useState<{ label: string; url: string } | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await create.mutateAsync({
        name: name.trim(),
        email: email.trim() || null,
        expires_in_days: days,
      });
      const who = res.invite.name || res.invite.email;
      setLink({
        label: who ? t("admin.inviteLinkFor", { who }) : t("admin.inviteLink"),
        url: linkUrl(res.path),
      });
      setName("");
      setEmail("");
    } catch (err) {
      setError(err);
    }
  }

  async function onRevoke(id: number) {
    if (!window.confirm(t("admin.confirmRevokeInvite"))) return;
    try {
      await revoke.mutateAsync(id);
      toast.success(t("admin.inviteRevoked"));
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <Section>
      <SubTitle>{t("admin.invites")}</SubTitle>
      <Muted>{t("admin.invitesHint")}</Muted>
      <FormGrid as="form" onSubmit={onSubmit} $min="11rem">
        <Field>
          <FieldLabel htmlFor="invite-name">{t("admin.name")}</FieldLabel>
          <Input
            id="invite-name"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="invite-email">{t("admin.emailOptional")}</FieldLabel>
          <Input
            id="invite-email"
            type="email"
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="invite-days">{t("admin.expiresIn")}</FieldLabel>
          <Select
            id="invite-days"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {EXPIRY_CHOICES.map((d) => (
              <option key={d} value={d}>
                {t("common.days", { count: d })}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" disabled={disabled || create.isPending}>
          {create.isPending ? t("admin.creating") : t("admin.createInvite")}
        </Button>
      </FormGrid>
      {error != null && <ErrorText>{errorText(error)}</ErrorText>}
      {link && <CopyLink label={link.label} url={link.url} />}

      {invites.isError ? (
        <ErrorText>{errorText(invites.error)}</ErrorText>
      ) : invites.data && invites.data.length === 0 ? (
        <Muted>{t("admin.noInvites")}</Muted>
      ) : (
        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>{t("admin.for")}</Th>
                <Th>{t("admin.status")}</Th>
                <Th>{t("admin.expiresUsed")}</Th>
                <Th $align="right" />
              </tr>
            </thead>
            <tbody>
              {(invites.data ?? []).map((i) => (
                <tr key={i.id}>
                  <Td>
                    {i.name || "—"}
                    <Small>{i.email ?? t("admin.anyEmail")}</Small>
                  </Td>
                  <Td>
                    <StatusBadge $status={i.status}>
                      {t(`admin.linkStatus.${i.status}`)}
                    </StatusBadge>
                  </Td>
                  <Td>
                    {i.used_at ? when(i.used_at) : when(i.expires_at)}
                    {i.used_by_email && <Small>{i.used_by_email}</Small>}
                  </Td>
                  <Td $align="right">
                    {i.status === "pending" && (
                      <TextButton
                        type="button"
                        $danger
                        disabled={disabled || revoke.isPending}
                        onClick={() => onRevoke(i.id)}
                      >
                        {t("admin.revoke")}
                      </TextButton>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </Section>
  );
}

function ResetLinksSection({ disabled }: { disabled: boolean }) {
  const resets = usePasswordResets();
  const revoke = useRevokePasswordReset();
  const toast = useToast();
  const t = useT();

  async function onRevoke(id: number) {
    if (!window.confirm(t("admin.confirmRevokeReset"))) return;
    try {
      await revoke.mutateAsync(id);
      toast.success(t("admin.resetRevoked"));
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <Section>
      <SubTitle>{t("admin.resetLinks")}</SubTitle>
      <Muted>{t("admin.resetLinksHint")}</Muted>
      {resets.isError ? (
        <ErrorText>{errorText(resets.error)}</ErrorText>
      ) : resets.data && resets.data.length === 0 ? (
        <Muted>{t("admin.noResetLinks")}</Muted>
      ) : (
        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>{t("admin.user")}</Th>
                <Th>{t("admin.status")}</Th>
                <Th>{t("admin.expiresUsed")}</Th>
                <Th $align="right" />
              </tr>
            </thead>
            <tbody>
              {(resets.data ?? []).map((r) => (
                <tr key={r.id}>
                  <Td>{r.user_email}</Td>
                  <Td>
                    <StatusBadge $status={r.status}>
                      {t(`admin.linkStatus.${r.status}`)}
                    </StatusBadge>
                  </Td>
                  <Td>{r.used_at ? when(r.used_at) : when(r.expires_at)}</Td>
                  <Td $align="right">
                    {r.status === "pending" && (
                      <TextButton
                        type="button"
                        $danger
                        disabled={disabled || revoke.isPending}
                        onClick={() => onRevoke(r.id)}
                      >
                        {t("admin.revoke")}
                      </TextButton>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </Section>
  );
}

const FeedbackItem = styled.li<{ $done: boolean }>`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  padding: ${({ theme }) => `${theme.space.md} 0`};
  border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
  opacity: ${({ $done }) => ($done ? 0.55 : 1)};

  &:first-child {
    border-top: 0;
    padding-top: 0;
  }
`;

const FeedbackList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
`;

const FeedbackMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

const FeedbackText = styled.p`
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`;

function FeedbackSection({ disabled }: { disabled: boolean }) {
  const list = useFeedbackList();
  const mark = useMarkFeedback();
  const toast = useToast();
  const t = useT();

  async function onMark(id: number, done: boolean) {
    try {
      await mark.mutateAsync({ id, done });
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <Section>
      <SubTitle>{t("feedback.admin.title")}</SubTitle>
      <Muted>{t("feedback.admin.hint")}</Muted>
      {list.isError ? (
        <ErrorText>{errorText(list.error)}</ErrorText>
      ) : list.data && list.data.length === 0 ? (
        <Muted>{t("feedback.admin.empty")}</Muted>
      ) : (
        <FeedbackList>
          {(list.data ?? []).map((f) => (
            <FeedbackItem key={f.id} $done={f.done_at != null}>
              <FeedbackMeta>
                <b>{f.user_name || f.user_email || t("feedback.admin.unknownUser")}</b>
                <span>{when(f.created_at)}</span>
                {f.page && (
                  <span>
                    {t("feedback.admin.page")}: <code>{f.page}</code>
                  </span>
                )}
                {f.done_at && <Badge>{t("feedback.admin.doneTag")}</Badge>}
                <TextButton
                  type="button"
                  disabled={disabled || mark.isPending}
                  onClick={() => onMark(f.id, f.done_at == null)}
                >
                  {f.done_at ? t("feedback.admin.reopen") : t("feedback.admin.done")}
                </TextButton>
              </FeedbackMeta>
              <FeedbackText>{f.message}</FeedbackText>
            </FeedbackItem>
          ))}
        </FeedbackList>
      )}
    </Section>
  );
}

/** Users, invites and reset links, without a page title — the Admin section
 *  of Ajustes. */
export function AdminSections() {
  const meta = useMeta();
  const t = useT();
  return (
    <Stack>
      {meta.demo_mode && <Muted>{t("admin.demoDisabled")}</Muted>}
      <FeedbackSection disabled={meta.demo_mode} />
      <InvitesSection disabled={meta.demo_mode} />
      <UsersSection disabled={meta.demo_mode} />
      <ResetLinksSection disabled={meta.demo_mode} />
    </Stack>
  );
}

export function Admin() {
  const meta = useMeta();
  const t = useT();
  return (
    <Stack>
      <PageTitle>{t("admin.title")}</PageTitle>
      {meta.demo_mode && <Muted>{t("admin.demoDisabled")}</Muted>}
      <FeedbackSection disabled={meta.demo_mode} />
      <InvitesSection disabled={meta.demo_mode} />
      <UsersSection disabled={meta.demo_mode} />
      <ResetLinksSection disabled={meta.demo_mode} />
    </Stack>
  );
}
