import { useState, type FormEvent } from "react";
import styled from "styled-components";

import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/Toast";
import {
  Button,
  Card,
  CardTitle,
  ErrorText,
  Field,
  FieldLabel,
  GhostButton,
  Input,
  Muted,
  PageTitle,
  Stack,
} from "../components/ui";
import {
  passwordProblem,
  useChangePassword,
  useLogoutEverywhere,
  useMe,
} from "../lib/access";
import { ApiError } from "../lib/api";
import { useMeta } from "../lib/meta";

const Section = styled(Card)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
  max-width: 36rem;
`;

const PasswordForm = styled.form`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.md};
`;

const Actions = styled.div`
  display: flex;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    & > * {
      flex: 1;
    }
  }
`;

const Detail = styled.p`
  overflow-wrap: anywhere;
`;

function errorText(err: unknown): string {
  return err instanceof ApiError && err.status !== 0
    ? err.message
    : "Could not reach the server";
}

function ProfileSection() {
  const me = useMe();
  return (
    <Section>
      <CardTitle>Profile</CardTitle>
      {me.data ? (
        <Stack $gap="xs">
          <Detail>{me.data.name || "—"}</Detail>
          <Muted>
            <Detail as="span">{me.data.email}</Detail>
            {me.data.is_admin && " · admin"}
          </Muted>
        </Stack>
      ) : (
        <Muted>Loading…</Muted>
      )}
    </Section>
  );
}

function PasswordSection({ disabled }: { disabled: boolean }) {
  const { signInWithToken } = useAuth();
  const change = useChangePassword();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(next, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    try {
      const res = await change.mutateAsync({
        current_password: current,
        new_password: next,
      });
      // The old token is dead now; carry on with the new one.
      signInWithToken(res.access_token);
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Password changed. Other devices were signed out");
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Section>
      <CardTitle>Change password</CardTitle>
      <PasswordForm onSubmit={onSubmit}>
        <Field>
          <FieldLabel htmlFor="current-password">Current password</FieldLabel>
          <Input
            id="current-password"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="new-password">New password</FieldLabel>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="confirm-password">Repeat new password</FieldLabel>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        <Actions>
          <Button
            type="submit"
            disabled={
              disabled || change.isPending || !current || !next || !confirm
            }
          >
            {change.isPending ? "Saving…" : "Change password"}
          </Button>
        </Actions>
        {error && <ErrorText>{error}</ErrorText>}
      </PasswordForm>
    </Section>
  );
}

function SessionsSection({ disabled }: { disabled: boolean }) {
  const { logout } = useAuth();
  const logoutAll = useLogoutEverywhere();
  const toast = useToast();

  async function onClick() {
    if (
      !window.confirm(
        "Sign out on every device, including this one? You'll need your password to sign back in.",
      )
    )
      return;
    try {
      await logoutAll.mutateAsync();
      logout();
      toast.success("Signed out everywhere");
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <Section>
      <CardTitle>Devices</CardTitle>
      <Muted>
        Lost a phone or signed in on a shared computer? This ends every
        session, including this one.
      </Muted>
      <Actions>
        <GhostButton
          type="button"
          onClick={onClick}
          disabled={disabled || logoutAll.isPending}
        >
          Sign out everywhere
        </GhostButton>
      </Actions>
    </Section>
  );
}

export function Account() {
  const meta = useMeta();
  return (
    <Stack>
      <PageTitle>Account</PageTitle>
      {meta.demo_mode && (
        <Muted>Account changes are disabled in the demo.</Muted>
      )}
      <ProfileSection />
      <PasswordSection disabled={meta.demo_mode} />
      <SessionsSection disabled={meta.demo_mode} />
    </Stack>
  );
}
