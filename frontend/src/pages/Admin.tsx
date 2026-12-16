import { useState, type FormEvent } from "react";
import styled from "styled-components";

import { CopyLink } from "../components/CopyLink";
import { useToast } from "../components/Toast";
import {
  Badge,
  Button,
  Card,
  CardTitle,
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
import { ApiError } from "../lib/api";
import { formatDate } from "../lib/format";
import { useMeta } from "../lib/meta";

const Section = styled(Card)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
`;

const StatusBadge = styled(Badge)<{ $status: LinkStatus }>`
  color: ${({ theme, $status }) =>
    $status === "pending"
      ? theme.color.primary
      : $status === "used"
        ? theme.color.success
        : theme.color.textMuted};
  text-transform: capitalize;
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

function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function errorText(err: unknown): string {
  return err instanceof ApiError && err.status !== 0
    ? err.message
    : "Could not reach the server";
}

function UsersSection({ disabled }: { disabled: boolean }) {
  const users = useAdminUsers();
  const createReset = useCreatePasswordReset();
  const toast = useToast();
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);

  async function issueReset(id: number, email: string) {
    if (
      !window.confirm(
        `Create a password-reset link for ${email}? Any earlier reset link for this user stops working.`,
      )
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
      <CardTitle>Users</CardTitle>
      {link && (
        <CopyLink label={`Reset link for ${link.email}`} url={link.url} />
      )}
      {users.isError ? (
        <ErrorText>{errorText(users.error)}</ErrorText>
      ) : (
        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Email</Th>
                <Th>Joined</Th>
                <Th $align="right">Password</Th>
              </tr>
            </thead>
            <tbody>
              {(users.data ?? []).map((u) => (
                <tr key={u.id}>
                  <Td>
                    {u.name || "—"}
                    {u.is_admin && <Small>admin</Small>}
                  </Td>
                  <Td>{u.email}</Td>
                  <Td>{formatDate(u.created_at)}</Td>
                  <Td $align="right">
                    <TextButton
                      type="button"
                      disabled={disabled || createReset.isPending}
                      onClick={() => issueReset(u.id, u.email)}
                    >
                      Reset link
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
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [days, setDays] = useState(7);
  const [error, setError] = useState<string | null>(null);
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
        label: who ? `Invite link for ${who}` : "Invite link",
        url: linkUrl(res.path),
      });
      setName("");
      setEmail("");
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function onRevoke(id: number) {
    if (!window.confirm("Revoke this invite? The link stops working.")) return;
    try {
      await revoke.mutateAsync(id);
      toast.success("Invite revoked");
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <Section>
      <CardTitle>Invites</CardTitle>
      <Muted>
        Each link creates one account and then stops working. Leave the email
        empty to let the person choose it.
      </Muted>
      <FormGrid as="form" onSubmit={onSubmit} $min="11rem">
        <Field>
          <FieldLabel htmlFor="invite-name">Name</FieldLabel>
          <Input
            id="invite-name"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="invite-email">Email (optional)</FieldLabel>
          <Input
            id="invite-email"
            type="email"
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="invite-days">Expires in</FieldLabel>
          <Select
            id="invite-days"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {EXPIRY_CHOICES.map((d) => (
              <option key={d} value={d}>
                {d === 1 ? "1 day" : `${d} days`}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" disabled={disabled || create.isPending}>
          {create.isPending ? "Creating…" : "Create invite"}
        </Button>
      </FormGrid>
      {error && <ErrorText>{error}</ErrorText>}
      {link && <CopyLink label={link.label} url={link.url} />}

      {invites.isError ? (
        <ErrorText>{errorText(invites.error)}</ErrorText>
      ) : invites.data && invites.data.length === 0 ? (
        <Muted>No invites yet.</Muted>
      ) : (
        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>For</Th>
                <Th>Status</Th>
                <Th>Expires / used</Th>
                <Th $align="right" />
              </tr>
            </thead>
            <tbody>
              {(invites.data ?? []).map((i) => (
                <tr key={i.id}>
                  <Td>
                    {i.name || "—"}
                    <Small>{i.email ?? "any email"}</Small>
                  </Td>
                  <Td>
                    <StatusBadge $status={i.status}>{i.status}</StatusBadge>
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
                        Revoke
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

  async function onRevoke(id: number) {
    if (!window.confirm("Revoke this reset link?")) return;
    try {
      await revoke.mutateAsync(id);
      toast.success("Reset link revoked");
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <Section>
      <CardTitle>Password reset links</CardTitle>
      <Muted>
        Create one from the users list. It works once, for 24 hours, and signs
        the user out everywhere.
      </Muted>
      {resets.isError ? (
        <ErrorText>{errorText(resets.error)}</ErrorText>
      ) : resets.data && resets.data.length === 0 ? (
        <Muted>No reset links yet.</Muted>
      ) : (
        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>User</Th>
                <Th>Status</Th>
                <Th>Expires / used</Th>
                <Th $align="right" />
              </tr>
            </thead>
            <tbody>
              {(resets.data ?? []).map((r) => (
                <tr key={r.id}>
                  <Td>{r.user_email}</Td>
                  <Td>
                    <StatusBadge $status={r.status}>{r.status}</StatusBadge>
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
                        Revoke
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

export function Admin() {
  const meta = useMeta();
  return (
    <Stack>
      <PageTitle>Admin</PageTitle>
      {meta.demo_mode && <Muted>Admin changes are disabled in the demo.</Muted>}
      <InvitesSection disabled={meta.demo_mode} />
      <UsersSection disabled={meta.demo_mode} />
      <ResetLinksSection disabled={meta.demo_mode} />
    </Stack>
  );
}
