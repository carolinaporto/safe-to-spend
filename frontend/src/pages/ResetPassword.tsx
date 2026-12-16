import { useState, type FormEvent } from "react";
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
  completeReset,
  PASSWORD_MIN_LENGTH,
  passwordProblem,
  useResetInfo,
} from "../lib/access";

export function ResetPassword() {
  const { token = "" } = useParams();
  const info = useResetInfo(token);
  const { signInWithToken } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const t = useT();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<UiError>(null);
  const [busy, setBusy] = useState(false);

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
      const res = await completeReset({ token, password });
      signInWithToken(res.access_token);
      toast.success(t("auth.passwordChanged"));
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
          <Muted>{t("auth.checkingLink")}</Muted>
        </AuthBox>
      </AuthScreen>
    );
  }

  if (info.isError) {
    return (
      <AuthScreen>
        <AuthBox>
          <AuthMasthead />
          <AuthHeading>{t("auth.resetUnavailable")}</AuthHeading>
          <AuthSub>{errorMessage(info.error)}</AuthSub>
          <Muted>{t("auth.askAdmin")}</Muted>
        </AuthBox>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen>
      <AuthBox>
        <AuthMasthead />
        <AuthHeading>{t("auth.chooseNewPassword")}</AuthHeading>
        <AuthSub>{t("auth.resetSub", { email: info.data.email })}</AuthSub>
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
            <FieldLabel htmlFor="password">{t("auth.newPassword")}</FieldLabel>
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
            <FieldLabel htmlFor="confirm">{t("auth.repeatNewPassword")}</FieldLabel>
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={busy || !password || !confirm}>
            {busy ? t("common.saving") : t("auth.setNewPassword")}
          </Button>
          {error != null && <ErrorText role="alert">{errorText(error)}</ErrorText>}
        </AuthForm>
      </AuthBox>
    </AuthScreen>
  );
}
