import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import styled from "styled-components";

import { useAuth } from "../auth/AuthContext";
import { LocaleSwitch } from "../components/LocaleSwitch";
import { ThemeSwitch } from "../components/ThemeSwitch";
import { useToast } from "../components/Toast";
import {
  Button,
  Card,
  DangerButton,
  ErrorText,
  Field,
  FieldLabel,
  GhostButton,
  Input,
  Muted,
  PageTitle,
  Stack,
} from "../components/ui";
import { SubTitle } from "../components/listing";
import { useT } from "../i18n";
import { errorText, type UiError } from "../i18n/errors";
import {
  PASSWORD_MIN_LENGTH,
  passwordProblem,
  useChangePassword,
  useLogoutEverywhere,
  useMe,
  useResetData,
  useUpdateName,
} from "../lib/access";
import { apiDownload } from "../lib/api";
import { ONBOARDING_PATH } from "../app/PlanGate";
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


const SubLabel = styled.span`
  display: block;
  margin-bottom: ${({ theme }) => theme.space.sm};
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.color.textMuted};
`;

function AppearanceSection() {
  const t = useT();
  return (
    <Section>
      <SubTitle>{t("account.appearance")}</SubTitle>
      <div>
        <SubLabel>{t("common.theme")}</SubLabel>
        <ThemeSwitch />
      </div>
      <div>
        <SubLabel>{t("common.languageHint")}</SubLabel>
        <LocaleSwitch />
      </div>
      <Muted>{t("account.appearanceHint")}</Muted>
    </Section>
  );
}

function ProfileSection({ disabled }: { disabled: boolean }) {
  const me = useMe();
  const save = useUpdateName();
  const toast = useToast();
  const t = useT();
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<UiError>(null);
  const value = name ?? me.data?.name ?? "";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await save.mutateAsync(value);
      setName(null);
      toast.success(t("account.nameSaved"));
    } catch (err) {
      setError(err);
    }
  }

  return (
    <Section>
      <SubTitle>{t("account.profile")}</SubTitle>
      {me.data ? (
        <Stack $gap="md">
          <Muted>
            <Detail as="span">{me.data.email}</Detail>
            {me.data.is_admin && ` · ${t("account.admin")}`}
          </Muted>
          <PasswordForm onSubmit={onSubmit}>
            <Field>
              <FieldLabel htmlFor="full-name">{t("account.fullName")}</FieldLabel>
              <Input
                id="full-name"
                autoComplete="name"
                maxLength={120}
                disabled={disabled}
                value={value}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Muted>{t("account.fullNameHint")}</Muted>
            {error != null && <ErrorText>{errorText(error)}</ErrorText>}
            <div>
              <Button
                type="submit"
                disabled={
                  disabled || save.isPending || value === me.data.name
                }
              >
                {t("account.saveName")}
              </Button>
            </div>
          </PasswordForm>
        </Stack>
      ) : (
        <Muted>{t("common.loading")}</Muted>
      )}
    </Section>
  );
}

function PasswordSection({ disabled }: { disabled: boolean }) {
  const { signInWithToken } = useAuth();
  const change = useChangePassword();
  const toast = useToast();
  const t = useT();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<UiError>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(next, confirm);
    if (problem) {
      setError({ key: problem, params: { min: PASSWORD_MIN_LENGTH } });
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
      toast.success(t("account.passwordChanged"));
    } catch (err) {
      setError(err);
    }
  }

  return (
    <Section>
      <SubTitle>{t("account.changePassword")}</SubTitle>
      <PasswordForm onSubmit={onSubmit}>
        <Field>
          <FieldLabel htmlFor="current-password">{t("account.currentPassword")}</FieldLabel>
          <Input
            id="current-password"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="new-password">{t("account.newPassword")}</FieldLabel>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="confirm-password">{t("account.repeatNewPassword")}</FieldLabel>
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
            {change.isPending ? t("common.saving") : t("account.changePassword")}
          </Button>
        </Actions>
        {error != null && <ErrorText>{errorText(error)}</ErrorText>}
      </PasswordForm>
    </Section>
  );
}

function SessionsSection({ disabled }: { disabled: boolean }) {
  const { logout } = useAuth();
  const logoutAll = useLogoutEverywhere();
  const toast = useToast();
  const t = useT();

  async function onClick() {
    if (
      !window.confirm(t("account.confirmSignOutEverywhere"))
    )
      return;
    try {
      await logoutAll.mutateAsync();
      logout();
      toast.success(t("account.signedOutEverywhere"));
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <Section>
      <SubTitle>{t("account.devices")}</SubTitle>
      <Muted>{t("account.devicesHint")}</Muted>
      <Actions>
        <GhostButton
          type="button"
          onClick={onClick}
          disabled={disabled || logoutAll.isPending}
        >
          {t("account.signOutEverywhere")}
        </GhostButton>
      </Actions>
    </Section>
  );
}

const CheckLabel = styled.label`
  display: flex;
  gap: ${({ theme }) => theme.space.sm};
  align-items: flex-start;
  cursor: pointer;
`;

/** Delete all of my data and go through the setup again. Needs the password
 *  and a typed confirmation word; offers a backup download first. */
function StartOverSection({ disabled }: { disabled: boolean }) {
  const reset = useResetData();
  const toast = useToast();
  const navigate = useNavigate();
  const t = useT();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [keep, setKeep] = useState(true);
  const [error, setError] = useState<UiError>(null);
  const word = t("account.confirmWord");
  const ready = !disabled && password !== "" && confirm.trim().toUpperCase() === word;

  async function backup() {
    try {
      await apiDownload("/api/backup", "safe-to-spend-backup.json");
    } catch {
      toast.error(t("account.backupFailed"));
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setError(null);
    try {
      await reset.mutateAsync({ current_password: password, keep_categories: keep });
      toast.success(t("account.startedOver"));
      navigate(ONBOARDING_PATH, { replace: true });
    } catch (err) {
      setError(err);
    }
  }

  return (
    <Section>
      <SubTitle>{t("account.startOver")}</SubTitle>
      <Muted>{t("account.startOverHint")}</Muted>
      <Actions>
        <GhostButton type="button" onClick={backup} disabled={disabled}>
          {t("account.downloadBackup")}
        </GhostButton>
      </Actions>
      <PasswordForm onSubmit={onSubmit}>
        <CheckLabel>
          <input
            type="checkbox"
            checked={keep}
            onChange={(e) => setKeep(e.target.checked)}
            disabled={disabled}
          />
          <span>{t("account.keepCategories")}</span>
        </CheckLabel>
        <Field>
          <FieldLabel htmlFor="start-over-password">
            {t("account.currentPassword")}
          </FieldLabel>
          <Input
            id="start-over-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={disabled}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="start-over-confirm">
            {t("account.typeToConfirm", { word })}
          </FieldLabel>
          <Input
            id="start-over-confirm"
            autoComplete="off"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={disabled}
          />
        </Field>
        {error != null && <ErrorText>{errorText(error)}</ErrorText>}
        <Actions>
          <DangerButton type="submit" disabled={!ready || reset.isPending}>
            {t("account.startOverButton")}
          </DangerButton>
        </Actions>
      </PasswordForm>
    </Section>
  );
}

/** Everything in "Meu acesso" (profile, password, devices), without a page
 *  title — used as a section of Ajustes. */
export function AccessSections() {
  const meta = useMeta();
  const t = useT();
  return (
    <Stack>
      {meta.demo_mode && <Muted>{t("account.demoDisabled")}</Muted>}
      <ProfileSection disabled={meta.demo_mode} />
      <PasswordSection disabled={meta.demo_mode} />
      <SessionsSection disabled={meta.demo_mode} />
      <StartOverSection disabled={meta.demo_mode} />
    </Stack>
  );
}

export function Account() {
  const meta = useMeta();
  const t = useT();
  return (
    <Stack>
      <PageTitle>{t("account.title")}</PageTitle>
      {meta.demo_mode && <Muted>{t("account.demoDisabled")}</Muted>}
      <ProfileSection disabled={meta.demo_mode} />
      <AppearanceSection />
      <PasswordSection disabled={meta.demo_mode} />
      <SessionsSection disabled={meta.demo_mode} />
    </Stack>
  );
}
