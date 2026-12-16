import { useEffect, useState, type FormEvent } from "react";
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
import { acceptInvite, passwordProblem, useInviteInfo } from "../lib/access";
import { ApiError } from "../lib/api";
import { formatDate } from "../lib/format";

function linkError(err: unknown): string {
  if (err instanceof ApiError && err.status !== 0) return err.message;
  return "Could not reach the server";
}

export function AcceptInvite() {
  const { token = "" } = useParams();
  const info = useInviteInfo(token);
  const { signInWithToken } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Prefill from the invite once it has loaded.
  useEffect(() => {
    if (!info.data) return;
    setName((n) => n || info.data.name);
    setEmail((e) => e || info.data.email || "");
  }, [info.data]);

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
      const res = await acceptInvite({ token, name, email, password });
      signInWithToken(res.access_token);
      toast.success("Welcome! Your account is ready");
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
          <Muted>Checking your invite…</Muted>
        </AuthBox>
      </AuthScreen>
    );
  }

  if (info.isError) {
    return (
      <AuthScreen>
        <AuthBox>
          <AuthHeading>Invite unavailable</AuthHeading>
          <AuthSub>{linkError(info.error)}</AuthSub>
          <Muted>Ask the person who invited you for a new link.</Muted>
        </AuthBox>
      </AuthScreen>
    );
  }

  const lockedEmail = info.data.email;

  return (
    <AuthScreen>
      <AuthBox>
        <AuthHeading>Create your account</AuthHeading>
        <AuthSub>
          You've been invited to safe-to-spend. This invite works once and
          expires on {formatDate(info.data.expires_at)}.
        </AuthSub>
        <AuthForm onSubmit={onSubmit}>
          <div>
            <FieldLabel htmlFor="name">Name</FieldLabel>
            <Input
              id="name"
              autoComplete="name"
              autoFocus
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              maxLength={254}
              value={email}
              readOnly={Boolean(lockedEmail)}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="confirm">Repeat password</FieldLabel>
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            disabled={busy || !name.trim() || !email || !password || !confirm}
          >
            {busy ? "Creating account…" : "Create account"}
          </Button>
          {error && <ErrorText>{error}</ErrorText>}
        </AuthForm>
      </AuthBox>
    </AuthScreen>
  );
}
