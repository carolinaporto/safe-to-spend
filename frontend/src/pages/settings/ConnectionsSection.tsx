// Settings → Connections: a read-only Wise token, so Lançamentos can bring
// Wise activity in without a CSV. The token is sent once and stored sealed;
// only its last four characters ever come back.

import { ArrowsClockwise, CheckCircle, LockSimple } from "@phosphor-icons/react";
import { useState } from "react";
import styled from "styled-components";

import {
  Button,
  Card,
  ErrorText,
  Field,
  FieldLabel,
  GhostButton,
  Input,
  Muted,
  Row,
} from "../../components/ui";
import { Primary, Secondary, SubTitle } from "../../components/listing";
import { useT } from "../../i18n";
import { errorText, type UiError } from "../../i18n/errors";
import { formatDateTime } from "../../lib/format";
import {
  useConnections,
  useConnectWise,
  useDisconnectWise,
} from "../../lib/queries";

const Section = styled(Card)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
`;

const Status = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};

  svg {
    color: ${({ theme }) => theme.color.success};
    flex: none;
  }
`;

const Steps = styled.ol`
  margin: 0;
  padding-left: 1.25rem;
  display: grid;
  gap: ${({ theme }) => theme.space.xs};
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
  line-height: ${({ theme }) => theme.lineHeight.normal};

  strong {
    color: ${({ theme }) => theme.color.text};
    font-weight: ${({ theme }) => theme.fontWeight.semibold};
  }
`;

const TokenRow = styled.form`
  display: flex;
  gap: ${({ theme }) => theme.space.sm};
  align-items: end;
  flex-wrap: wrap;

  > :first-child {
    flex: 1 1 16rem;
  }
`;

const Safe = styled(Muted)`
  display: flex;
  gap: ${({ theme }) => theme.space.xs};
  align-items: flex-start;
  font-size: ${({ theme }) => theme.fontSize.xs};

  svg {
    flex: none;
    margin-top: 2px;
  }
`;

const AutoNote = styled(Muted)`
  display: flex;
  gap: ${({ theme }) => theme.space.xs};
  align-items: flex-start;
  font-size: ${({ theme }) => theme.fontSize.sm};

  svg {
    flex: none;
    margin-top: 3px;
  }
`;

const Danger = styled(GhostButton)`
  color: ${({ theme }) => theme.color.danger};
`;

export function ConnectionsSection() {
  const t = useT();
  const connections = useConnections();
  const connect = useConnectWise();
  const disconnect = useDisconnectWise();
  const [token, setToken] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [error, setError] = useState<UiError>(null);

  if (connections.isLoading) return null;
  if (!connections.data?.available) {
    return (
      <Section>
        <Muted>{t("settings.connections.unavailable")}</Muted>
      </Section>
    );
  }

  const wise = connections.data.connections.find((c) => c.provider === "wise");
  const showForm = !wise || replacing;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await connect.mutateAsync(token.trim());
      setToken("");
      setReplacing(false);
    } catch (err) {
      setError(err);
    }
  }

  async function remove() {
    if (!window.confirm(t("settings.connections.disconnectConfirm"))) return;
    setError(null);
    try {
      await disconnect.mutateAsync();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <Section>
      <SubTitle>Wise</SubTitle>

      {wise && (
        <Row $gap="md" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <Status>
            <CheckCircle size={20} weight="fill" />
            <div>
              <Primary>{t("settings.connections.connected")}</Primary>
              <Secondary>
                {t("settings.connections.tokenEnds", { hint: wise.token_hint })}
                {" · "}
                {wise.last_synced_at
                  ? t("settings.connections.lastSync", {
                      date: formatDateTime(wise.last_synced_at),
                    })
                  : t("settings.connections.neverSynced")}
              </Secondary>
            </div>
          </Status>
          <Row $gap="xs">
            {!replacing && (
              <GhostButton type="button" onClick={() => setReplacing(true)}>
                {t("settings.connections.replace")}
              </GhostButton>
            )}
            <Danger type="button" onClick={remove} disabled={disconnect.isPending}>
              {t("settings.connections.disconnect")}
            </Danger>
          </Row>
        </Row>
      )}

      {wise && (
        <AutoNote>
          <ArrowsClockwise size={14} />
          {wise.auto_accounts.length > 0
            ? t("settings.connections.autoOn", {
                accounts: wise.auto_accounts.join(", "),
              })
            : t("settings.connections.autoOff")}
        </AutoNote>
      )}

      {showForm && (
        <>
          {!wise && (
            <Steps>
              <li>{t("settings.connections.step1")}</li>
              <li>{t("settings.connections.step2")}</li>
              <li>{t("settings.connections.step3")}</li>
            </Steps>
          )}
          <TokenRow onSubmit={save}>
            <Field>
              <FieldLabel htmlFor="wise-token">
                {t("settings.connections.tokenLabel")}
              </FieldLabel>
              <Input
                id="wise-token"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              />
            </Field>
            <Button type="submit" disabled={token.trim().length < 8 || connect.isPending}>
              {connect.isPending
                ? t("settings.connections.checking")
                : t("settings.connections.connect")}
            </Button>
            {replacing && (
              <GhostButton type="button" onClick={() => setReplacing(false)}>
                {t("common.cancel")}
              </GhostButton>
            )}
          </TokenRow>
          <Safe>
            <LockSimple size={14} />
            {t("settings.connections.safe")}
          </Safe>
        </>
      )}

      {error != null && <ErrorText>{errorText(error)}</ErrorText>}
    </Section>
  );
}
