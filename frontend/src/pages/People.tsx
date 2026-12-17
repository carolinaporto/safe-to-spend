import { HandCoins, Plus, TrashSimple } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import styled from "styled-components";

import {
  Badge,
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
  Select,
  Stack,
  Table,
  TableScroll,
  Td,
  Th,
} from "../components/ui";
import { toneFill, toneText, type Tone } from "../components/placar";
import { useT } from "../i18n";
import { errorText, type UiError } from "../i18n/errors";
import { ApiError } from "../lib/api";
import { formatMoney } from "../lib/format";
import { useMeta } from "../lib/meta";
import {
  useAccounts,
  useDeletePerson,
  usePeople,
  usePeopleBalances,
  useSavePerson,
  useSettlePerson,
} from "../lib/queries";
import type { PersonRole } from "../lib/types";

const ROLES: PersonRole[] = ["roommate", "parent", "other", "me"];

const SectionTitle = styled(CardTitle)`
  margin-bottom: ${({ theme }) => theme.space.md};
`;

const BalanceGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
  gap: ${({ theme }) => theme.space.md};
`;

// Owed to you = good (success); you owe = needs attention (warning).
const BalanceCard = styled(Card)<{ $tone: Tone }>`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  border-left: 4px solid
    ${({ theme, $tone }) =>
      $tone === "neutral" ? theme.color.borderSoft : toneFill(theme, $tone).bg};
`;

const NetValue = styled.span<{ $tone: Tone }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: ${({ theme, $tone }) => toneText(theme, $tone)};
`;

const SettleRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  flex-wrap: wrap;
`;

const AddForm = styled.form`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr));
  gap: ${({ theme }) => theme.space.sm};
  align-items: end;
`;

function tone(net: string): Tone {
  if (net.startsWith("-")) return "warning";
  if (Number.parseFloat(net) > 0) return "success";
  return "neutral";
}

/** "Who owes whom": balances per person, with settle-up. Lançamentos → Pessoas. */
export function PeopleBalances() {
  const people = usePeople();
  const balances = usePeopleBalances();
  const accounts = useAccounts();
  const settle = useSettlePerson();
  const meta = useMeta();
  const t = useT();
  const [error, setError] = useState<UiError>(null);
  const ownAccounts = (accounts.data ?? []).filter(
    (a) => a.is_owned && a.is_active,
  );
  const [settleAccount, setSettleAccount] = useState<Record<number, string>>({});

  const nameById = useMemo(
    () => new Map((people.data ?? []).map((p) => [p.id, p.name] as const)),
    [people.data],
  );

  async function doSettle(personId: number) {
    setError(null);
    const accountId = Number(settleAccount[personId] ?? ownAccounts[0]?.id);
    if (!accountId) return;
    try {
      await settle.mutateAsync({ id: personId, account_id: accountId });
    } catch (err) {
      setError(err instanceof ApiError ? err : "people.couldNotSettle");
    }
  }

  return (
    <div>
      <SectionTitle>{t("people.whoOwes")}</SectionTitle>
      {(balances.data ?? []).length === 0 && (
        <Muted>{t("people.allSettled")}</Muted>
      )}
      <BalanceGrid>
        {(balances.data ?? []).map((b) => {
          const tn = tone(b.net_usd);
          return (
            <BalanceCard key={b.person_id} $tone={tn}>
              <strong>{nameById.get(b.person_id) ?? b.name}</strong>
              <NetValue $tone={tn}>
                {tn === "warning"
                  ? t("people.youOwe", { amount: formatMoney(b.i_owe_usd) })
                  : tn === "success"
                    ? t("people.owesYou", {
                        amount: formatMoney(b.owed_to_me_usd),
                      })
                    : t("people.settled")}
              </NetValue>
              {tn !== "neutral" && (
                <Muted>
                  {t("people.breakdown", {
                    owed: formatMoney(b.owed_to_me_usd),
                    owe: formatMoney(b.i_owe_usd),
                  })}
                </Muted>
              )}
              {!meta.demo_mode && tn !== "neutral" && (
                <SettleRow>
                  <Select
                    aria-label={t("people.settleInto")}
                    value={
                      settleAccount[b.person_id] ??
                      String(ownAccounts[0]?.id ?? "")
                    }
                    onChange={(e) =>
                      setSettleAccount({
                        ...settleAccount,
                        [b.person_id]: e.target.value,
                      })
                    }
                  >
                    {ownAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                  <Button
                    type="button"
                    disabled={settle.isPending}
                    onClick={() => doSettle(b.person_id)}
                  >
                    <HandCoins size={16} /> {t("people.markSettled")}
                  </Button>
                </SettleRow>
              )}
            </BalanceCard>
          );
        })}
      </BalanceGrid>
      {error != null && <ErrorText role="alert">{errorText(error)}</ErrorText>}
    </div>
  );
}

/** The people list: add / delete people you share costs with. No page title. */
/** `titled={false}` where the page already names the section (Settings). */
export function PeopleRegistry({ titled = true }: { titled?: boolean }) {
  const people = usePeople();
  const save = useSavePerson();
  const remove = useDeletePerson();
  const meta = useMeta();
  const t = useT();
  const [error, setError] = useState<UiError>(null);
  const [draft, setDraft] = useState({ name: "", role: "roommate", notes: "" });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({ ...draft });
      setDraft({ ...draft, name: "", notes: "" });
    } catch (err) {
      setError(err instanceof ApiError ? err : "people.couldNotSave");
    }
  }

  return (
    <Card>
      {titled && <SectionTitle>{t("people.title")}</SectionTitle>}
      <TableScroll>
        <Table>
          <thead>
            <tr>
              <Th>{t("people.name")}</Th>
              <Th>{t("people.role")}</Th>
              <Th>{t("people.notes")}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {(people.data ?? []).map((p) => (
              <tr key={p.id}>
                <Td>{p.name}</Td>
                <Td>
                  <Badge>{t(`people.roles.${p.role}`)}</Badge>
                </Td>
                <Td>{p.notes || "—"}</Td>
                <Td>
                  {!meta.demo_mode && p.role !== "me" && (
                    <GhostButton
                      type="button"
                      aria-label={t("people.deleteAria", { name: p.name })}
                      onClick={() => remove.mutate(p.id)}
                    >
                      <TrashSimple size={14} />
                    </GhostButton>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>

      {!meta.demo_mode && (
        <AddForm onSubmit={add}>
          <Field>
            <FieldLabel>{t("people.name")}</FieldLabel>
            <Input
              required
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("people.role")}</FieldLabel>
            <Select
              value={draft.role}
              onChange={(e) => setDraft({ ...draft, role: e.target.value })}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`people.roles.${r}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("people.notes")}</FieldLabel>
            <Input
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
            />
          </Field>
          <Button type="submit" disabled={save.isPending}>
            <Plus size={16} /> {t("people.addPerson")}
          </Button>
        </AddForm>
      )}
      {error != null && <ErrorText role="alert">{errorText(error)}</ErrorText>}
    </Card>
  );
}

export function People() {
  const t = useT();
  return (
    <Stack $gap="xl">
      <PageTitle>{t("people.title")}</PageTitle>
      <PeopleBalances />
      <PeopleRegistry />
    </Stack>
  );
}
