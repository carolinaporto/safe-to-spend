import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import {
  AuthBox,
  AuthForm,
  AuthHeading,
  AuthScreen,
  AuthSub,
} from "../components/AuthCard";
import { useToast } from "../components/Toast";
import { Button, ErrorText, FieldLabel, Input, Muted } from "../components/ui";
import { completeReset, passwordProblem, useResetInfo } from "../lib/access";
import { ApiError } from "../lib/api";

function linkError(err: unknown): string {
  if (err instanceof ApiError && err.status !== 0) return err.message;
  return "Could not reach the server";
}

export function ResetPassword() {
  const { token = "" } = useParams();
  const info = useResetInfo(token);
  const { signInWithToken } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await completeReset({ token, password });
      signInWithToken(res.access_token);
      toast.success("Password changed");
      navigate("/", { replace: true });
    } catch (err) {
      setError(linkError(err));
    } finally {
      setBusy(false);
    }
  }

  if (info.isPending) {
    return (
      <AuthScreen>
        <AuthBox>
          <Muted>Checking your link…</Muted>
        </AuthBox>
      </AuthScreen>
    );
  }

  if (info.isError) {
    return (
      <AuthScreen>
        <AuthBox>
          <AuthHeading>Reset link unavailable</AuthHeading>
          <AuthSub>{linkError(info.error)}</AuthSub>
          <Muted>Ask the app's admin for a new link.</Muted>
        </AuthBox>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen>
      <AuthBox>
        <AuthHeading>Choose a new password</AuthHeading>
        <AuthSub>
          For {info.data.email}. You'll be signed out on every other device.
        </AuthSub>
        <AuthForm onSubmit={onSubmit}>
          {/* Lets password managers file the new password under the account. */}
          <input
            type="email"
            autoComplete="username"
            value={info.data.email}
            readOnly
            hidden
          />
          <div>
            <FieldLabel htmlFor="password">New password</FieldLabel>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="confirm">Repeat new password</FieldLabel>
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={busy || !password || !confirm}>
            {busy ? "Saving…" : "Set new password"}
          </Button>
          {error && <ErrorText>{error}</ErrorText>}
        </AuthForm>
      </AuthBox>
    </AuthScreen>
  );
}
