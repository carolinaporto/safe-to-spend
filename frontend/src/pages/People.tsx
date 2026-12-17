import { HandCoins, Plus, TrashSimple, X } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import styled from "styled-components";

import {
  Button,
  Card,
  CardHead,
  CardTitle,
  ErrorText,
  Field,
  GhostButton,
  FieldLabel,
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
  Actions,
  FormFoot,
  FormHead,
  FormPanel,
  HeaderAction,
  IconButton,
  PhoneOnly,
  Primary,
  Secondary,
  WideTd,
  WideTh,
} from "../components/listing";
import { toneText, type Tone } from "../components/placar";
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

const BalanceList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
`;

const BalanceItem = styled.li`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs} ${({ theme }) => theme.space.lg};
  padding: ${({ theme }) => theme.space.md} 0;
  border-bottom: 1px solid ${({ theme }) => theme.color.borderSoft};

  &:last-child {
    border-bottom: 0;
  }

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    grid-template-columns: minmax(0, 1fr) auto;
  }
`;

const NetValue = styled.span<{ $tone: Tone }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.lg};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: ${({ theme, $tone }) => toneText(theme, $tone)};
`;

// While its settle-up is open the button keeps its space on wide screens
// (so the amount doesn't jump) and leaves the row on phones.
const SettleCell = styled.div<{ $open: boolean }>`
  visibility: ${({ $open }) => ($open ? "hidden" : "visible")};

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    display: ${({ $open }) => ($open ? "none" : "block")};
    grid-column: 2;
    justify-self: end;
  }
`;

const SettlePanel = styled.div`
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  flex-wrap: wrap;
  padding: ${({ theme }) => theme.space.md};
  background: ${({ theme }) => theme.color.bg};
  border-radius: ${({ theme }) => theme.radius.md};

  label {
    font-size: ${({ theme }) => theme.fontSize.sm};
    color: ${({ theme }) => theme.color.textMuted};
  }

  select {
    flex: 1 1 10rem;
    max-width: 18rem;
  }
`;

/** Sign of an API money string, read off its digits (no float). */
function tone(net: string): Tone {
  if (!/[1-9]/.test(net)) return "neutral";
  return net.trim().startsWith("-") ? "warning" : "success";
}

const nonZero = (amount: string) => /[1-9]/.test(amount);

/** "Who owes whom": balances per person, with settle-up. Lançamentos → Pessoas.
 *  `action` sits beside the title (e.g. a link to manage people). */
export function PeopleBalances({ action }: { action?: React.ReactNode } = {}) {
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
  // The person whose settle-up is open, and the account picked for it.
  const [settling, setSettling] = useState<number | null>(null);
  const [settleAccount, setSettleAccount] = useState("");

  const nameById = useMemo(
    () => new Map((people.data ?? []).map((p) => [p.id, p.name] as const)),
    [people.data],
  );

  function openSettle(personId: number) {
    setError(null);
    setSettling(personId);
    setSettleAccount(String(ownAccounts[0]?.id ?? ""));
  }

  async function doSettle(personId: number) {
    setError(null);
    const accountId = Number(settleAccount);
    if (!accountId) return;
    try {
      await settle.mutateAsync({ id: personId, account_id: accountId });
      setSettling(null);
    } catch (err) {
      setError(err instanceof ApiError ? err : "people.couldNotSettle");
    }
  }

  const rows = balances.data ?? [];

  return (
    <Card>
      <CardHead>
        <CardTitle>{t("people.whoOwes")}</CardTitle>
        {action}
      </CardHead>
      {rows.length === 0 && <Muted>{t("people.allSettled")}</Muted>}
      <BalanceList>
        {rows.map((b) => {
          const tn = tone(b.net_usd);
          const both = nonZero(b.owed_to_me_usd) && nonZero(b.i_owe_usd);
          const open = settling === b.person_id;
          return (
            <BalanceItem key={b.person_id}>
              <div>
                <Primary>{nameById.get(b.person_id) ?? b.name}</Primary>
                <Secondary>
                  {tn === "warning"
                    ? t("people.youOweShort")
                    : tn === "success"
                      ? t("people.owesYouShort")
                      : t("people.settled")}
                  {both &&
                    ` · ${t("people.breakdown", {
                      owed: formatMoney(b.owed_to_me_usd),
                      owe: formatMoney(b.i_owe_usd),
                    })}`}
                </Secondary>
              </div>
              <NetValue $tone={tn}>
                {tn === "warning"
                  ? formatMoney(b.i_owe_usd)
                  : tn === "success"
                    ? formatMoney(b.owed_to_me_usd)
                    : formatMoney("0")}
              </NetValue>
              {!meta.demo_mode && tn !== "neutral" && (
                <SettleCell $open={open}>
                  <GhostButton
                    type="button"
                    disabled={open}
                    onClick={() => openSettle(b.person_id)}
                  >
                    <HandCoins size={16} aria-hidden /> {t("people.settle")}
                  </GhostButton>
                </SettleCell>
              )}
              {open && (
                <SettlePanel>
                  <label htmlFor={`settle-${b.person_id}`}>
                    {t("people.settleInto")}
                  </label>
                  <Select
                    id={`settle-${b.person_id}`}
                    value={settleAccount}
                    onChange={(e) => setSettleAccount(e.target.value)}
                  >
                    {ownAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                  <Button
                    type="button"
                    disabled={settle.isPending || !settleAccount}
                    onClick={() => doSettle(b.person_id)}
                  >
                    {t("people.markSettled")}
                  </Button>
                  <IconButton
                    type="button"
                    aria-label={t("common.cancel")}
                    onClick={() => setSettling(null)}
                  >
                    <X size={18} />
                  </IconButton>
                </SettlePanel>
              )}
            </BalanceItem>
          );
        })}
      </BalanceList>
      {error != null && <ErrorText role="alert">{errorText(error)}</ErrorText>}
    </Card>
  );
}

/** The people list: add / delete people you share costs with. */
/** `titled={false}` where the page already names the section (Settings). */
export function PeopleRegistry({ titled = true }: { titled?: boolean }) {
  const people = usePeople();
  const save = useSavePerson();
  const remove = useDeletePerson();
  const meta = useMeta();
  const t = useT();
  const [error, setError] = useState<UiError>(null);
  const [draft, setDraft] = useState({ name: "", role: "roommate", notes: "" });
  const [formOpen, setFormOpen] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({ ...draft });
      setDraft({ ...draft, name: "", notes: "" });
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof ApiError ? err : "people.couldNotSave");
    }
  }

  const list = people.data ?? [];
  const showForm = !meta.demo_mode && formOpen;
  const newButton = !meta.demo_mode && !showForm && (
    <Button type="button" onClick={() => setFormOpen(true)}>
      <Plus size={16} /> {t("people.newPerson")}
    </Button>
  );

  return (
    <Card>
      <Stack>
        {titled ? (
          <CardHead>
            <CardTitle>{t("people.title")}</CardTitle>
            {newButton}
          </CardHead>
        ) : (
          newButton && <HeaderAction>{newButton}</HeaderAction>
        )}

        {showForm && (
          <FormPanel onSubmit={add}>
            <FormHead>
              <h3>{t("people.newPerson")}</h3>
              <IconButton
                type="button"
                aria-label={t("common.close")}
                onClick={() => setFormOpen(false)}
              >
                <X size={18} />
              </IconButton>
            </FormHead>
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
            <FormFoot>
              <Button type="submit" disabled={save.isPending}>
                {t("people.addPerson")}
              </Button>
            </FormFoot>
          </FormPanel>
        )}

        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>{t("people.name")}</Th>
                <WideTh>{t("people.notes")}</WideTh>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id}>
                  <Td>
                    <Primary>{p.name}</Primary>
                    <Secondary>{t(`people.roles.${p.role}`)}</Secondary>
                    {p.notes && <PhoneOnly>{p.notes}</PhoneOnly>}
                  </Td>
                  <WideTd>
                    {p.notes || <Secondary as="span">—</Secondary>}
                  </WideTd>
                  <Td>
                    <Actions>
                      {!meta.demo_mode && p.role !== "me" && (
                        <IconButton
                          type="button"
                          $danger
                          aria-label={t("people.deleteAria", { name: p.name })}
                          onClick={() => remove.mutate(p.id)}
                        >
                          <TrashSimple size={18} />
                        </IconButton>
                      )}
                    </Actions>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
        {error != null && <ErrorText role="alert">{errorText(error)}</ErrorText>}
      </Stack>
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
