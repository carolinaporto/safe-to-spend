import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import {
  AuthBox,
  AuthForm,
  AuthHeading,
  AuthMasthead,
  AuthScreen,
  AuthSub,
} from "../components/AuthCard";
import { useToast } from "../components/Toast";
import { Button, ErrorText, FieldLabel, Input, Muted } from "../components/ui";
import { useT } from "../i18n";
import {errorMessage, errorText, type UiError } from "../i18n/errors";
import {
  acceptInvite,
  PASSWORD_MIN_LENGTH,
  passwordProblem,
  useInviteInfo,
} from "../lib/access";
import { formatDate } from "../lib/format";

export function AcceptInvite() {
  const { token = "" } = useParams();
  const info = useInviteInfo(token);
  const { signInWithToken } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const t = useT();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<UiError>(null);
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
      setError({ key: problem, params: { min: PASSWORD_MIN_LENGTH } });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await acceptInvite({ token, name, email, password });
      signInWithToken(res.access_token);
      toast.success(t("auth.welcome"));
      navigate("/", { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (info.isPending) {
    return (
      <AuthScreen>
        <AuthBox>
          <Muted>{t("auth.checkingInvite")}</Muted>
        </AuthBox>
      </AuthScreen>
    );
  }

  if (info.isError) {
    return (
      <AuthScreen>
        <AuthBox>
          <AuthMasthead />
          <AuthHeading>{t("auth.inviteUnavailable")}</AuthHeading>
          <AuthSub>{errorMessage(info.error)}</AuthSub>
          <Muted>{t("auth.askNewInvite")}</Muted>
        </AuthBox>
      </AuthScreen>
    );
  }

  const lockedEmail = info.data.email;

  return (
    <AuthScreen>
      <AuthBox>
        <AuthMasthead />
        <AuthHeading>{t("auth.createAccount")}</AuthHeading>
        <AuthSub>
          {t("auth.inviteSub", { date: formatDate(info.data.expires_at) })}
        </AuthSub>
        <AuthForm onSubmit={onSubmit}>
          <div>
            <FieldLabel htmlFor="name">{t("auth.name")}</FieldLabel>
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
            <FieldLabel htmlFor="email">{t("auth.email")}</FieldLabel>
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
            <FieldLabel htmlFor="password">{t("auth.password")}</FieldLabel>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="confirm">{t("auth.repeatPassword")}</FieldLabel>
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
            {busy ? t("auth.creatingAccount") : t("auth.createAccountButton")}
          </Button>
          {error != null && <ErrorText role="alert">{errorText(error)}</ErrorText>}
        </AuthForm>
      </AuthBox>
    </AuthScreen>
  );
}
