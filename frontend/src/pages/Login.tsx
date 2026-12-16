import { useState, type FormEvent } from "react";

import { useAuth } from "../auth/AuthContext";
import {
  AuthBox,
  AuthFootnote,
  AuthForm,
  AuthMasthead,
  AuthScreen,
  AuthSub,
} from "../components/AuthCard";
import { useToast } from "../components/Toast";
import { Button, ErrorText, FieldLabel, Input } from "../components/ui";
import { useT } from "../i18n";
import {errorMessage, errorText, type UiError } from "../i18n/errors";

export function Login() {
  const { login } = useAuth();
  const toast = useToast();
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<UiError>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      toast.success(t("auth.signedIn"));
    } catch (err) {
      setError(err);
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen>
      <AuthBox>
        <AuthMasthead headline />
        <AuthSub>{t("auth.signInSub")}</AuthSub>
        <AuthForm onSubmit={onSubmit}>
          <div>
            <FieldLabel htmlFor="email">{t("auth.email")}</FieldLabel>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="password">{t("auth.password")}</FieldLabel>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={busy || !email || !password}>
            {busy ? t("auth.signingIn") : t("auth.signIn")}
          </Button>
          {error != null && <ErrorText role="alert">{errorText(error)}</ErrorText>}
        </AuthForm>
        <AuthFootnote>{t("auth.inviteOnly")}</AuthFootnote>
      </AuthBox>
    </AuthScreen>
  );
}
