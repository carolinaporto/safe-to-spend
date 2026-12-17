import {
  Archive,
  ArrowCounterClockwise,
  ArrowsClockwise,
  Bank,
  CaretLeft,
  CaretRight,
  Info,
  Palette,
  PencilSimple,
  Play,
  Plus,
  ShieldCheck,
  Storefront,
  Tag,
  Target,
  TrashSimple,
  UserCircle,
  UsersThree,
  X,
  type Icon,
} from "@phosphor-icons/react";
import {
  createContext,
  Fragment,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import styled from "styled-components";

import { DecimalInput } from "../components/DecimalInput";
import { LocaleSwitch } from "../components/LocaleSwitch";
import { ThemeSwitch } from "../components/ThemeSwitch";
import {
  Button,
  Card,
  ErrorText,
  Field,
  FieldLabel,
  Input,
  Num,
  PageTitle,
  Select,
  Stack,
  Table,
  TableScroll,
  Td,
  Th,
} from "../components/ui";
import { useT, type TKey } from "../i18n";
import { errorText, type UiError } from "../i18n/errors";
import { formatDate, formatMoney, getBaseCurrency } from "../lib/format";
import { useMe } from "../lib/access";
import { useMeta } from "../lib/meta";
import { settingsPath, type SettingsSection } from "../lib/routes";
import { useMediaQuery } from "../lib/useMediaQuery";
import { AccessSections } from "./Account";
import { AdminSections } from "./Admin";
import { PeopleRegistry } from "./People";
import { PlanSection } from "./settings/PlanSection";
import {
  useAccounts,
  useCategories,
  useDeleteAccount,
  useDeleteCategory,
  useDeleteMerchantRule,
  useDeleteRecurringRule,
  useMerchantRules,
  usePeople,
  useRecurringRules,
  useRunRecurringRule,
  useSaveAccount,
  useSaveCategory,
  useSaveMerchantRule,
  useSaveRecurringRule,
} from "../lib/queries";
import type {
  Account,
  CategoryNature,
  RecurringFrequency,
  RecurringRule,
} from "../lib/types";

const NATURES: CategoryNature[] = [
  "essential",
  "discretionary",
  "fixed",
  "setup",
  "fee",
  "income",
];

// Shown next to the nature picker so it's clear which bucket a new category
// belongs in.
const NATURE_HELP: Record<CategoryNature, TKey> = {
  essential: "settings.categories.help.essential",
  discretionary: "settings.categories.help.discretionary",
  setup: "settings.categories.help.setup",
  fixed: "settings.categories.help.fixed",
  fee: "settings.categories.help.fee",
  income: "settings.categories.help.income",
};

const NATURE_LABEL: Record<CategoryNature, TKey> = {
  essential: "common.nature.essential",
  discretionary: "common.nature.discretionary",
  setup: "common.nature.setup",
  fixed: "common.nature.fixed",
  fee: "common.nature.fee",
  income: "common.nature.income",
};

const ACCOUNT_KINDS = [
  "checking",
  "savings",
  "investment",
  "credit_card",
  "cash",
  "external",
] as const;
type AccountKindKey = (typeof ACCOUNT_KINDS)[number];
const KIND_LABEL: Record<AccountKindKey, TKey> = {
  checking: "settings.accounts.kinds.checking",
  savings: "settings.accounts.kinds.savings",
  investment: "settings.accounts.kinds.investment",
  credit_card: "settings.accounts.kinds.credit_card",
  cash: "settings.accounts.kinds.cash",
  external: "settings.accounts.kinds.external",
};
const kindLabel = (k: string) =>
  k in KIND_LABEL ? KIND_LABEL[k as AccountKindKey] : null;

const FREQ_LABEL: Record<RecurringFrequency, TKey> = {
  weekly: "settings.recurring.frequencies.weekly",
  monthly: "settings.recurring.frequencies.monthly",
  yearly: "settings.recurring.frequencies.yearly",
};

const Section = styled(Card)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.lg};
`;

const NatureGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
  gap: ${({ theme }) => theme.space.xl};
`;

const NatureGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
`;

/* Group heading: a colour dot, the name, how many. */
const NatureLabel = styled.h3<{ $nature?: CategoryNature }>`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.md};
  font-weight: ${({ theme }) => theme.fontWeight.bold};

  &::before {
    content: "";
    width: 0.625rem;
    height: 0.625rem;
    border-radius: ${({ theme }) => theme.radius.pill};
    background: ${({ theme, $nature }) =>
      $nature ? theme.nature[$nature] : theme.color.border};
  }

  small {
    font-size: ${({ theme }) => theme.fontSize.xs};
    font-weight: ${({ theme }) => theme.fontWeight.regular};
    color: ${({ theme }) => theme.color.textMuted};
  }
`;

const Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.space.xs};
`;

const ChipAction = styled.button<{ $danger?: boolean }>`
  display: inline-grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  border: none;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: transparent;
  color: ${({ theme }) => theme.color.textMuted};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.color.surface};
    color: ${({ theme, $danger }) =>
      $danger ? theme.color.danger : theme.color.text};
  }
`;

const ChipName = styled.button`
  min-height: 2rem;
  padding: ${({ theme }) => `0 ${theme.space.md}`};
  border: none;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
`;

/* Just the name; click it to show archive / delete. */
const Chip = styled.span<{ $archived: boolean; $open: boolean }>`
  display: inline-flex;
  align-items: center;
  padding-right: ${({ theme, $open }) => ($open ? theme.space.xxs : "0")};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.color.surfaceRaised};
  box-shadow: ${({ theme, $open }) =>
    $open ? `inset 0 0 0 1px ${theme.color.border}` : "none"};
  font-size: ${({ theme }) => theme.fontSize.sm};
  opacity: ${({ $archived }) => ($archived ? 0.6 : 1)};
  transition: box-shadow ${({ theme }) => theme.transition.fast};

  &:hover {
    box-shadow: inset 0 0 0 1px ${({ theme }) => theme.color.border};
  }
`;

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/* Settings puts a slot next to the section heading; a section's main
 * action ("New account") goes there. Without the slot (onboarding) it
 * stays above the list. */
const HeaderSlot = createContext<HTMLElement | null>(null);

function HeaderAction({ children }: { children: ReactNode }) {
  const slot = useContext(HeaderSlot);
  return slot ? createPortal(children, slot) : <Toolbar>{children}</Toolbar>;
}

/* ----------------------------------------------------- list sections */

/* Above a list: an optional note on the left, the "New …" button right. */
const Toolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.space.md};
  flex-wrap: wrap;
`;

/* Quiet row actions: just the icon, a tint on hover. */
const IconButton = styled.button<{ $danger?: boolean }>`
  display: inline-grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  flex: none;
  border: none;
  border-radius: ${({ theme }) => theme.radius.md};
  background: transparent;
  color: ${({ theme }) => theme.color.textMuted};
  cursor: pointer;
  transition: background ${({ theme }) => theme.transition.fast},
    color ${({ theme }) => theme.transition.fast};

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.color.surfaceRaised};
    color: ${({ theme, $danger }) =>
      $danger ? theme.color.danger : theme.color.text};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.space.xxs};
`;

/* Name on top, the detail under it. */
const Primary = styled.span`
  display: block;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  font-size: ${({ theme }) => theme.fontSize.md};
`;

const Secondary = styled.span`
  display: block;
  margin-top: 1px;
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

const Check = styled.input`
  width: 1.125rem;
  height: 1.125rem;
  accent-color: ${({ theme }) => theme.color.primary};
  cursor: pointer;
`;

/* Columns that give way on a phone. */
const WideTh = styled(Th)`
  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    display: none;
  }
`;

const WideTd = styled(Td)`
  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    display: none;
  }
`;

const PhoneOnly = styled(Secondary)`
  display: none;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    display: block;
  }
`;

const Dimmed = styled.tr<{ $off: boolean }>`
  opacity: ${({ $off }) => ($off ? 0.55 : 1)};
`;

/* The add / edit form, only while it's open. */
const FormPanel = styled.form`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: ${({ theme }) => theme.space.md};
  align-items: end;
  padding: ${({ theme }) => theme.space.lg};
  background: ${({ theme }) => theme.color.bg};
  border: 1px solid ${({ theme }) => theme.color.borderSoft};
  border-radius: ${({ theme }) => theme.radius.lg};
`;

const FormHead = styled.div`
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.md};

  h3 {
    font-size: ${({ theme }) => theme.fontSize.md};
    font-weight: ${({ theme }) => theme.fontWeight.bold};
  }
`;

const FormFoot = styled.div`
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  flex-wrap: wrap;

  p {
    flex: 1 1 18rem;
    font-size: ${({ theme }) => theme.fontSize.xs};
    color: ${({ theme }) => theme.color.textMuted};
  }
`;

const PrefRow = styled.div`
  display: grid;
  grid-template-columns: minmax(10rem, 14rem) minmax(0, 1fr);
  gap: ${({ theme }) => `${theme.space.sm} ${theme.space.lg}`};
  align-items: center;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const PrefControl = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
  min-width: 0;
`;

const Hint = styled.span`
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
`;

function AppearanceSection() {
  const t = useT();
  return (
    <Section>
      <PrefRow>
        <FieldLabel as="span">{t("settings.appearance.theme")}</FieldLabel>
        <PrefControl>
          <div>
            <ThemeSwitch />
          </div>
          <Hint>{t("settings.appearance.themeHint")}</Hint>
        </PrefControl>
      </PrefRow>
      <PrefRow>
        <FieldLabel as="span">{t("common.languageHint")}</FieldLabel>
        <PrefControl>
          <LocaleSwitch />
          <Hint>{t("settings.appearance.languageHint")}</Hint>
        </PrefControl>
      </PrefRow>
    </Section>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

/** A card's balance is negative while money is owed; people type the debt
 * as a positive number. */
function shownBalance(kind: string, balance: string): string {
  if (kind !== "credit_card") return balance;
  const n = -Number(balance);
  return (Object.is(n, -0) ? 0 : n).toFixed(2);
}

function signedBalance(kind: string, typed: string): string {
  const value = (typed.trim() || "0").replace(",", ".");
  if (kind !== "credit_card") return value;
  const n = -Number(value);
  return (Object.is(n, -0) ? 0 : n).toFixed(2);
}

const blankAccount = () => ({
  name: "",
  institution: "",
  kind: "checking",
  currency: getBaseCurrency(),
  opening_balance: "0",
  // What the bank shows today; for a card, what is owed (positive).
  today_balance: "0",
  opening_date: today(),
  statement_day: "",
  due_day: "",
  owner_person_id: "",
});

export function AccountsSection() {
  const t = useT();
  const accounts = useAccounts();
  const people = usePeople();
  const save = useSaveAccount();
  const remove = useDeleteAccount();
  const meta = useMeta();
  const [error, setError] = useState<UiError>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState(blankAccount);

  function startEdit(a: Account) {
    setEditingId(a.id);
    setDraft({
      name: a.name,
      institution: a.institution,
      kind: a.kind,
      currency: a.currency,
      opening_balance: a.opening_balance,
      today_balance: shownBalance(a.kind, a.balance),
      opening_date: a.opening_date.slice(0, 10),
      statement_day: a.statement_day ? String(a.statement_day) : "",
      due_day: a.due_day ? String(a.due_day) : "",
      owner_person_id: a.owner_person_id ? String(a.owner_person_id) : "",
    });
    setError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setFormOpen(false);
    setDraft(blankAccount());
    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const typed = signedBalance(draft.kind, draft.today_balance);
    const original = accounts.data?.find((a) => a.id === editingId);
    const body: Record<string, unknown> = {
      name: draft.name,
      institution: draft.institution,
      opening_date: draft.opening_date,
      statement_day: draft.statement_day ? Number(draft.statement_day) : null,
      due_day: draft.due_day ? Number(draft.due_day) : null,
      owner_person_id:
        draft.kind === "external" && draft.owner_person_id
          ? Number(draft.owner_person_id)
          : null,
    };
    if (editingId === null) {
      body.opening_balance = typed;
    } else if (
      original &&
      draft.today_balance !== shownBalance(original.kind, original.balance)
    ) {
      // The server solves the opening balance so the balance lands here,
      // whatever was imported before or after.
      body.current_balance = typed;
    }
    try {
      if (editingId !== null) {
        await save.mutateAsync({ id: editingId, ...body });
        cancelEdit();
      } else {
        await save.mutateAsync({
          ...body,
          kind: draft.kind,
          currency: draft.currency,
        });
        cancelEdit();
      }
    } catch (err) {
      setError(err ?? "settings.couldNotSave");
    }
  }

  async function del(id: number) {
    setError(null);
    try {
      await remove.mutateAsync(id);
    } catch (err) {
      setError(err ?? "settings.couldNotDelete");
    }
  }

  const list = accounts.data ?? [];
  const showForm = formOpen || editingId !== null || (accounts.isSuccess && list.length === 0);
  const editingName = list.find((a) => a.id === editingId)?.name ?? "";

  return (
    <Section>
      {!meta.demo_mode && !showForm && (
        <HeaderAction>
          <Button type="button" onClick={() => setFormOpen(true)}>
            <Plus size={16} /> {t("settings.accounts.new")}
          </Button>
        </HeaderAction>
      )}

      {showForm && (
        <FormPanel onSubmit={submit}>
          <FormHead>
            <h3>
              {editingId !== null
                ? t("settings.accounts.editing", { name: editingName })
                : t("settings.accounts.new")}
            </h3>
            {list.length > 0 && (
              <IconButton type="button" aria-label={t("common.close")} onClick={cancelEdit}>
                <X size={18} />
              </IconButton>
            )}
          </FormHead>
        <Field>
          <FieldLabel>{t("settings.accounts.name")}</FieldLabel>
          <Input
            required
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel>{t("settings.accounts.institution")}</FieldLabel>
          <Input
            value={draft.institution}
            onChange={(e) =>
              setDraft({ ...draft, institution: e.target.value })
            }
          />
        </Field>
        <Field>
          <FieldLabel>{t("settings.accounts.kind")}</FieldLabel>
          <Select
            value={draft.kind}
            disabled={editingId !== null}
            onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
          >
            {ACCOUNT_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(KIND_LABEL[k])}
              </option>
            ))}
          </Select>
        </Field>
        <Field>
          <FieldLabel>{t("settings.accounts.currency")}</FieldLabel>
          <Select
            value={draft.currency}
            disabled={editingId !== null}
            onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
          >
            <option value="USD">USD</option>
            <option value="BRL">BRL</option>
          </Select>
        </Field>
        <Field>
          <FieldLabel>
            {draft.kind === "credit_card"
              ? t("settings.accounts.owedToday")
              : t("settings.accounts.balanceToday")}
          </FieldLabel>
          <DecimalInput
            value={draft.today_balance}
            onChange={(e) =>
              setDraft({ ...draft, today_balance: e.target.value })
            }
          />
        </Field>
        <Field>
          <FieldLabel>{t("settings.accounts.openingDate")}</FieldLabel>
          <Input
            type="date"
            value={draft.opening_date}
            onChange={(e) =>
              setDraft({ ...draft, opening_date: e.target.value })
            }
          />
        </Field>
        {draft.kind === "credit_card" && (
          <>
            <Field>
              <FieldLabel>{t("settings.accounts.statementDay")}</FieldLabel>
              <Input
                inputMode="numeric"
                placeholder={t("settings.accounts.egDay", { day: 3 })}
                value={draft.statement_day}
                onChange={(e) =>
                  setDraft({ ...draft, statement_day: e.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel>{t("settings.accounts.dueDay")}</FieldLabel>
              <Input
                inputMode="numeric"
                placeholder={t("settings.accounts.egDay", { day: 25 })}
                value={draft.due_day}
                onChange={(e) =>
                  setDraft({ ...draft, due_day: e.target.value })
                }
              />
            </Field>
          </>
        )}
        {draft.kind === "external" && (
          <Field>
            <FieldLabel>{t("settings.accounts.owner")}</FieldLabel>
            <Select
              value={draft.owner_person_id}
              onChange={(e) =>
                setDraft({ ...draft, owner_person_id: e.target.value })
              }
            >
              <option value="">—</option>
              {(people.data ?? [])
                .filter((p) => p.role !== "me")
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </Select>
          </Field>
        )}
          <FormFoot>
            <Button type="submit" disabled={save.isPending}>
              {editingId !== null
                ? t("settings.saveChanges")
                : t("settings.accounts.add")}
            </Button>
            <p>{t("settings.accounts.balanceTodayHint")}</p>
          </FormFoot>
        </FormPanel>
      )}

      {list.length > 0 && (
        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>{t("settings.accounts.name")}</Th>
                <Th $align="right">{t("settings.accounts.balance")}</Th>
                <Th $align="center">{t("settings.accounts.active")}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <Dimmed key={a.id} $off={!a.is_active}>
                  <Td>
                    <Primary>{a.name}</Primary>
                    <Secondary>
                      {[
                        a.institution !== a.name ? a.institution : "",
                        kindLabel(a.kind)
                          ? t(kindLabel(a.kind) as TKey)
                          : a.kind.replace("_", " "),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Secondary>
                  </Td>
                  <Td $align="right">
                    <Num>{formatMoney(a.balance, a.currency)}</Num>
                  </Td>
                  <Td $align="center">
                    <Check
                      type="checkbox"
                      aria-label={t("settings.accounts.activeFor", {
                        name: a.name,
                      })}
                      checked={a.is_active}
                      onChange={(e) =>
                        save.mutate({ id: a.id, is_active: e.target.checked })
                      }
                    />
                  </Td>
                  <Td>
                    <Actions>
                      <IconButton
                        type="button"
                        disabled={meta.demo_mode}
                        onClick={() => startEdit(a)}
                        aria-label={t("settings.accounts.editFor", {
                          name: a.name,
                        })}
                      >
                        <PencilSimple size={18} />
                      </IconButton>
                      <IconButton
                        type="button"
                        $danger
                        disabled={meta.demo_mode}
                        onClick={() => del(a.id)}
                        aria-label={t("settings.accounts.deleteFor", {
                          name: a.name,
                        })}
                      >
                        <TrashSimple size={18} />
                      </IconButton>
                    </Actions>
                  </Td>
                </Dimmed>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
      {error != null && <ErrorText>{errorText(error)}</ErrorText>}
    </Section>
  );
}

function CategoriesSection() {
  const t = useT();
  const categories = useCategories();
  const save = useSaveCategory();
  const remove = useDeleteCategory();
  const meta = useMeta();
  const [error, setError] = useState<UiError>(null);
  const [draft, setDraft] = useState({ name: "", nature: "essential" });
  const [formOpen, setFormOpen] = useState(false);
  // The chip whose actions (archive, delete) are showing.
  const [picked, setPicked] = useState<number | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({ ...draft });
      setDraft({ ...draft, name: "" });
      setFormOpen(false);
    } catch (err) {
      setError(err ?? "settings.couldNotSave");
    }
  }

  async function del(id: number) {
    setError(null);
    try {
      await remove.mutateAsync(id);
    } catch (err) {
      setError(err ?? "settings.couldNotDelete");
    }
  }

  const all = categories.data ?? [];
  const archived = all.filter((c) => c.is_archived);
  const showForm = !meta.demo_mode && formOpen;

  const chip = (c: (typeof all)[number]) => (
    <Chip key={c.id} $archived={c.is_archived} $open={picked === c.id}>
      <ChipName
        type="button"
        aria-expanded={picked === c.id}
        onClick={() => setPicked(picked === c.id ? null : c.id)}
      >
        {c.name}
      </ChipName>
      {picked === c.id && (
      <>
      <ChipAction
        type="button"
        title={
          c.is_archived
            ? t("settings.categories.restore")
            : t("settings.categories.archive")
        }
        aria-label={t(
          c.is_archived
            ? "settings.categories.restoreFor"
            : "settings.categories.archiveFor",
          { name: c.name },
        )}
        onClick={() => {
          setPicked(null);
          save.mutate({ id: c.id, is_archived: !c.is_archived });
        }}
      >
        {c.is_archived ? (
          <ArrowCounterClockwise size={14} />
        ) : (
          <Archive size={14} />
        )}
      </ChipAction>
      {!meta.demo_mode && (
        <ChipAction
          type="button"
          $danger
          aria-label={t("settings.categories.deleteFor", { name: c.name })}
          onClick={() => del(c.id)}
        >
          <X size={14} />
        </ChipAction>
      )}
      </>
      )}
    </Chip>
  );

  return (
    <Section>
      {!meta.demo_mode && !showForm && (
        <HeaderAction>
          <Button type="button" onClick={() => setFormOpen(true)}>
            <Plus size={16} /> {t("settings.categories.new")}
          </Button>
        </HeaderAction>
      )}

      {showForm && (
        <FormPanel onSubmit={add}>
          <FormHead>
            <h3>{t("settings.categories.new")}</h3>
            <IconButton
              type="button"
              aria-label={t("common.close")}
              onClick={() => setFormOpen(false)}
            >
              <X size={18} />
            </IconButton>
          </FormHead>
          <Field>
            <FieldLabel>{t("settings.categories.name")}</FieldLabel>
            <Input
              required
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("settings.categories.nature")}</FieldLabel>
            <Select
              value={draft.nature}
              onChange={(e) => setDraft({ ...draft, nature: e.target.value })}
            >
              {NATURES.map((n) => (
                <option key={n} value={n}>
                  {t(NATURE_LABEL[n])}
                </option>
              ))}
            </Select>
          </Field>
          <FormFoot>
            <Button type="submit" disabled={save.isPending}>
              {t("settings.categories.add")}
            </Button>
            <p>{t(NATURE_HELP[draft.nature as CategoryNature])}</p>
          </FormFoot>
        </FormPanel>
      )}

      <NatureGrid>
        {NATURES.map((nature) => {
          const inNature = all.filter(
            (c) => c.nature === nature && !c.is_archived,
          );
          if (inNature.length === 0) return null;
          return (
            <NatureGroup key={nature}>
              <NatureLabel $nature={nature} title={t(NATURE_HELP[nature])}>
                {capitalize(t(NATURE_LABEL[nature]))}
                <small>{inNature.length}</small>
              </NatureLabel>
              <Chips>{inNature.map(chip)}</Chips>
            </NatureGroup>
          );
        })}
        {archived.length > 0 && (
          <NatureGroup>
            <NatureLabel>
              {t("settings.categories.archived")}
              <small>{archived.length}</small>
            </NatureLabel>
            <Chips>{archived.map(chip)}</Chips>
          </NatureGroup>
        )}
      </NatureGrid>
      {error != null && <ErrorText>{errorText(error)}</ErrorText>}
    </Section>
  );
}

function MerchantRulesSection() {
  const t = useT();
  const rules = useMerchantRules();
  const categories = useCategories();
  const save = useSaveMerchantRule();
  const remove = useDeleteMerchantRule();
  const meta = useMeta();
  const [error, setError] = useState<UiError>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState({
    pattern: "",
    match_type: "contains",
    category_id: "",
    merchant_clean: "",
    priority: "100",
  });

  const catName = new Map(
    (categories.data ?? []).map((c) => [c.id, c.name] as const),
  );

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({
        pattern: draft.pattern,
        match_type: draft.match_type,
        category_id: draft.category_id ? Number(draft.category_id) : null,
        merchant_clean: draft.merchant_clean || null,
        priority: Number(draft.priority) || 100,
      });
      setDraft({ ...draft, pattern: "", merchant_clean: "" });
      setFormOpen(false);
    } catch (err) {
      setError(err ?? "settings.couldNotSave");
    }
  }

  const list = rules.data ?? [];
  const showForm = !meta.demo_mode && formOpen;

  return (
    <Section>
      {!meta.demo_mode && !showForm && (
        <HeaderAction>
          <Button type="button" onClick={() => setFormOpen(true)}>
            <Plus size={16} /> {t("settings.merchant.new")}
          </Button>
        </HeaderAction>
      )}

      {showForm && (
        <FormPanel onSubmit={add}>
          <FormHead>
            <h3>{t("settings.merchant.new")}</h3>
            <IconButton
              type="button"
              aria-label={t("common.close")}
              onClick={() => setFormOpen(false)}
            >
              <X size={18} />
            </IconButton>
          </FormHead>
          <Field>
            <FieldLabel>{t("settings.merchant.pattern")}</FieldLabel>
            <Input
              required
              value={draft.pattern}
              onChange={(e) => setDraft({ ...draft, pattern: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("settings.merchant.match")}</FieldLabel>
            <Select
              value={draft.match_type}
              onChange={(e) =>
                setDraft({ ...draft, match_type: e.target.value })
              }
            >
              <option value="contains">
                {t("settings.merchant.contains")}
              </option>
              <option value="regex">{t("settings.merchant.regex")}</option>
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("settings.merchant.category")}</FieldLabel>
            <Select
              value={draft.category_id}
              onChange={(e) =>
                setDraft({ ...draft, category_id: e.target.value })
              }
            >
              <option value="">—</option>
              {(categories.data ?? [])
                .filter((c) => !c.is_archived)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("settings.merchant.cleanName")}</FieldLabel>
            <Input
              value={draft.merchant_clean}
              onChange={(e) =>
                setDraft({ ...draft, merchant_clean: e.target.value })
              }
            />
          </Field>
          <Field>
            <FieldLabel>{t("settings.merchant.priority")}</FieldLabel>
            <Input
              inputMode="numeric"
              value={draft.priority}
              onChange={(e) => setDraft({ ...draft, priority: e.target.value })}
            />
          </Field>
          <FormFoot>
            <Button type="submit" disabled={save.isPending}>
              {t("settings.merchant.add")}
            </Button>
          </FormFoot>
        </FormPanel>
      )}

      {list.length > 0 && (
        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>{t("settings.merchant.pattern")}</Th>
                <Th>{t("settings.merchant.category")}</Th>
                <WideTh $align="right">{t("settings.merchant.priority")}</WideTh>
                <WideTh $align="right">{t("settings.merchant.hits")}</WideTh>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <Td>
                    <Primary>{r.merchant_clean || r.pattern}</Primary>
                    <Secondary>
                      {r.match_type === "regex"
                        ? t("settings.merchant.regex")
                        : t("settings.merchant.contains")}{" "}
                      <Num>“{r.pattern}”</Num>
                    </Secondary>
                  </Td>
                  <Td>{r.category_id ? catName.get(r.category_id) : "—"}</Td>
                  <WideTd $align="right">
                    <Num>{r.priority}</Num>
                  </WideTd>
                  <WideTd $align="right">
                    <Num>{r.hit_count}</Num>
                  </WideTd>
                  <Td>
                    <Actions>
                      <IconButton
                        type="button"
                        $danger
                        disabled={meta.demo_mode}
                        aria-label={t("settings.merchant.deleteFor", {
                          pattern: r.pattern,
                        })}
                        onClick={() => remove.mutate(r.id)}
                      >
                        <TrashSimple size={18} />
                      </IconButton>
                    </Actions>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
      {error != null && <ErrorText>{errorText(error)}</ErrorText>}
    </Section>
  );
}

const FREQUENCIES: RecurringFrequency[] = ["weekly", "monthly", "yearly"];

function RecurringRulesSection() {
  const t = useT();
  const rules = useRecurringRules();
  const accounts = useAccounts();
  const categories = useCategories();
  const save = useSaveRecurringRule();
  const remove = useDeleteRecurringRule();
  const run = useRunRecurringRule();
  const meta = useMeta();
  const [error, setError] = useState<UiError>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState({
    name: "",
    account_id: "",
    category_id: "",
    amount: "",
    currency: getBaseCurrency(),
    frequency: "monthly",
    day_of_month: "1",
    start_date: today(),
    is_income: false,
  });

  const accountName = new Map(
    (accounts.data ?? []).map((a) => [a.id, a.name] as const),
  );
  const catName = new Map(
    (categories.data ?? []).map((c) => [c.id, c.name] as const),
  );

  function startEdit(r: RecurringRule) {
    setEditingId(r.id);
    setDraft({
      name: r.name,
      account_id: String(r.account_id),
      category_id: r.category_id ? String(r.category_id) : "",
      amount: r.amount,
      currency: r.currency,
      frequency: r.frequency,
      day_of_month: String(r.day_of_month),
      start_date: r.start_date.slice(0, 10),
      is_income: r.is_income,
    });
    setError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setFormOpen(false);
    setDraft({
      name: "",
      account_id: "",
      category_id: "",
      amount: "",
      currency: getBaseCurrency(),
      frequency: "monthly",
      day_of_month: "1",
      start_date: today(),
      is_income: false,
    });
    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body = {
      name: draft.name,
      account_id: Number(draft.account_id),
      category_id: draft.category_id ? Number(draft.category_id) : null,
      amount: draft.amount,
      currency: draft.currency,
      frequency: draft.frequency,
      day_of_month: Number(draft.day_of_month) || 1,
      start_date: draft.start_date,
      is_income: draft.is_income,
    };
    try {
      if (editingId !== null) {
        await save.mutateAsync({ id: editingId, ...body });
        cancelEdit();
      } else {
        await save.mutateAsync(body);
        cancelEdit();
      }
    } catch (err) {
      setError(err ?? "settings.couldNotSave");
    }
  }

  const list = rules.data ?? [];
  const showForm = !meta.demo_mode && (formOpen || editingId !== null);
  const editingName = list.find((r) => r.id === editingId)?.name ?? "";

  return (
    <Section>
      {!meta.demo_mode && !showForm && (
        <HeaderAction>
          <Button type="button" onClick={() => setFormOpen(true)}>
            <Plus size={16} /> {t("settings.recurring.new")}
          </Button>
        </HeaderAction>
      )}

      {showForm && (
        <FormPanel onSubmit={submit}>
          <FormHead>
            <h3>
              {editingId !== null
                ? t("settings.recurring.editing", { name: editingName })
                : t("settings.recurring.new")}
            </h3>
            <IconButton type="button" aria-label={t("common.close")} onClick={cancelEdit}>
              <X size={18} />
            </IconButton>
          </FormHead>
          <Field>
            <FieldLabel>{t("settings.recurring.name")}</FieldLabel>
            <Input
              required
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("settings.recurring.account")}</FieldLabel>
            <Select
              required
              value={draft.account_id}
              onChange={(e) =>
                setDraft({ ...draft, account_id: e.target.value })
              }
            >
              <option value="">{t("common.select")}</option>
              {(accounts.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("settings.recurring.category")}</FieldLabel>
            <Select
              value={draft.category_id}
              onChange={(e) =>
                setDraft({ ...draft, category_id: e.target.value })
              }
            >
              <option value="">—</option>
              {(categories.data ?? [])
                .filter((c) => !c.is_archived)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("settings.recurring.amount")}</FieldLabel>
            <DecimalInput
              required
              value={draft.amount}
              onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel>{t("settings.recurring.currency")}</FieldLabel>
            <Select
              value={draft.currency}
              onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
            >
              <option value="USD">USD</option>
              <option value="BRL">BRL</option>
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("settings.recurring.frequency")}</FieldLabel>
            <Select
              value={draft.frequency}
              onChange={(e) =>
                setDraft({ ...draft, frequency: e.target.value })
              }
            >
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {t(FREQ_LABEL[f])}
                </option>
              ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel>{t("settings.recurring.dayOfMonth")}</FieldLabel>
            <Input
              inputMode="numeric"
              value={draft.day_of_month}
              onChange={(e) =>
                setDraft({ ...draft, day_of_month: e.target.value })
              }
            />
          </Field>
          <Field>
            <FieldLabel>{t("settings.recurring.startDate")}</FieldLabel>
            <Input
              type="date"
              value={draft.start_date}
              onChange={(e) =>
                setDraft({ ...draft, start_date: e.target.value })
              }
            />
          </Field>
          <Field>
            <FieldLabel>{t("settings.recurring.kind")}</FieldLabel>
            <Select
              value={draft.is_income ? "income" : "expense"}
              onChange={(e) =>
                setDraft({ ...draft, is_income: e.target.value === "income" })
              }
            >
              <option value="expense">{t("settings.recurring.expense")}</option>
              <option value="income">{t("settings.recurring.income")}</option>
            </Select>
          </Field>
          <FormFoot>
            <Button type="submit" disabled={save.isPending}>
              {editingId !== null
                ? t("settings.saveChanges")
                : t("settings.recurring.add")}
            </Button>
          </FormFoot>
        </FormPanel>
      )}

      {list.length > 0 && (
        <TableScroll>
          <Table>
            <thead>
              <tr>
                <Th>{t("settings.recurring.name")}</Th>
                <Th $align="right">{t("settings.recurring.amount")}</Th>
                <WideTh>{t("settings.recurring.every")}</WideTh>
                <WideTh>{t("settings.recurring.lastRun")}</WideTh>
                <Th />
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <Td>
                    <Primary>
                      {r.name}
                      {r.is_income ? ` ${t("settings.recurring.incomeTag")}` : ""}
                    </Primary>
                    <Secondary>
                      {[
                        accountName.get(r.account_id),
                        r.category_id ? catName.get(r.category_id) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Secondary>
                    <PhoneOnly>
                      {r.frequency === "monthly"
                        ? t("settings.recurring.monthlyDay", {
                            day: r.day_of_month,
                          })
                        : t(FREQ_LABEL[r.frequency])}
                    </PhoneOnly>
                  </Td>
                  <Td $align="right">
                    <Num $tone={r.is_income ? "success" : undefined}>
                      {formatMoney(r.amount, r.currency)}
                    </Num>
                  </Td>
                  <WideTd>
                    {r.frequency === "monthly"
                      ? t("settings.recurring.monthlyDay", {
                          day: r.day_of_month,
                        })
                      : t(FREQ_LABEL[r.frequency])}
                  </WideTd>
                  <WideTd>
                    {r.last_generated_date ? (
                      <Num>{formatDate(r.last_generated_date)}</Num>
                    ) : (
                      <Secondary as="span">{t("settings.recurring.never")}</Secondary>
                    )}
                  </WideTd>
                  <Td>
                    {!meta.demo_mode && (
                      <Actions>
                        <IconButton
                          type="button"
                          title={t("settings.recurring.runNow")}
                          aria-label={t("settings.recurring.runNowFor", {
                            name: r.name,
                          })}
                          onClick={() => run.mutate(r.id)}
                          disabled={run.isPending}
                        >
                          <Play size={18} />
                        </IconButton>
                        <IconButton
                          type="button"
                          aria-label={t("settings.recurring.editFor", {
                            name: r.name,
                          })}
                          onClick={() => startEdit(r)}
                        >
                          <PencilSimple size={18} />
                        </IconButton>
                        <IconButton
                          type="button"
                          $danger
                          aria-label={t("settings.recurring.deleteFor", {
                            name: r.name,
                          })}
                          onClick={() => remove.mutate(r.id)}
                        >
                          <TrashSimple size={18} />
                        </IconButton>
                      </Actions>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
      {error != null && <ErrorText>{errorText(error)}</ErrorText>}
    </Section>
  );
}

type SectionDef = {
  id: SettingsSection;
  group: "use" | "prefs" | "access" | "admin";
};

const SECTIONS: SectionDef[] = [
  { id: "plan", group: "use" },
  { id: "accounts", group: "use" },
  { id: "recurring", group: "use" },
  { id: "categories", group: "use" },
  { id: "rules", group: "use" },
  { id: "people", group: "use" },
  { id: "appearance", group: "prefs" },
  { id: "access", group: "access" },
  { id: "admin", group: "admin" },
];

const GROUPS = ["use", "prefs", "access", "admin"] as const;

function SectionBody({ id }: { id: SettingsSection }) {
  switch (id) {
    case "plan":
      return <PlanSection />;
    case "accounts":
      return <AccountsSection />;
    case "recurring":
      return <RecurringRulesSection />;
    case "categories":
      return <CategoriesSection />;
    case "rules":
      return <MerchantRulesSection />;
    case "people":
      return <PeopleRegistry titled={false} />;
    case "appearance":
      return <AppearanceSection />;
    case "access":
      return <AccessSections />;
    case "admin":
      return <AdminSections />;
  }
}

/* ------------------------------------------------------------ layout */

const SECTION_ICON: Record<SettingsSection, Icon> = {
  plan: Target,
  accounts: Bank,
  recurring: ArrowsClockwise,
  categories: Tag,
  rules: Storefront,
  people: UsersThree,
  appearance: Palette,
  access: UserCircle,
  admin: ShieldCheck,
};

const Layout = styled.div`
  display: grid;
  grid-template-columns: 17rem minmax(0, 68rem);
  gap: ${({ theme }) => theme.space.xxxl};
  align-items: start;

  @media (max-width: calc(${({ theme }) => theme.bp.lg} - 0.02px)) {
    grid-template-columns: 13rem minmax(0, 1fr);
    gap: ${({ theme }) => theme.space.xl};
  }

  @media (max-width: calc(${({ theme }) => theme.bp.md} - 0.02px)) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Menu = styled.nav`
  position: sticky;
  top: calc(
    ${({ theme }) => theme.layout.topNavHeight} +
      ${({ theme }) => theme.space.xl}
  );
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xxs};

  @media (max-width: calc(${({ theme }) => theme.bp.md} - 0.02px)) {
    position: static;
    gap: 0;
  }
`;

/* Desktop: a thin rule between groups. Phone: the group's name. */
const GroupLabel = styled.span`
  display: block;
  height: 1px;
  margin: ${({ theme }) => `${theme.space.md} ${theme.space.md}`};
  background: ${({ theme }) => theme.color.borderSoft};
  font-size: 0;

  &:first-child {
    display: none;
  }

  @media (max-width: calc(${({ theme }) => theme.bp.md} - 0.02px)) {
    height: auto;
    margin: 0;
    background: none;
    padding: ${({ theme }) => `${theme.space.xl} 0 ${theme.space.sm}`};
    font-size: ${({ theme }) => theme.fontSize.sm};
    font-weight: ${({ theme }) => theme.fontWeight.semibold};
    color: ${({ theme }) => theme.color.textMuted};

    &:first-child {
      display: block;
      padding-top: 0;
    }
  }
`;

const MenuLink = styled(Link)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.md};
  padding: ${({ theme }) => `${theme.space.sm} ${theme.space.md}`};
  border-radius: ${({ theme }) => theme.radius.md};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.md};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  text-decoration: none;
  transition: background ${({ theme }) => theme.transition.fast},
    color ${({ theme }) => theme.transition.fast};

  svg {
    flex: none;
  }

  &:hover {
    color: ${({ theme }) => theme.color.text};
    background: ${({ theme }) => theme.color.surface};
  }

  &[aria-current="page"] {
    color: ${({ theme }) => theme.color.text};
    font-weight: ${({ theme }) => theme.fontWeight.bold};
    background: ${({ theme }) => theme.color.surfaceRaised};

    svg {
      color: ${({ theme }) => theme.color.primary};
    }
  }

  small {
    display: none;
  }

  /* On a phone the menu is the page: one grouped list with a hint per row. */
  @media (max-width: calc(${({ theme }) => theme.bp.md} - 0.02px)) {
    padding: ${({ theme }) => theme.space.md};
    background: ${({ theme }) => theme.color.surface};
    border: 1px solid ${({ theme }) => theme.color.borderSoft};
    border-radius: 0;
    color: ${({ theme }) => theme.color.text};

    & + & {
      border-top: none;
    }

    svg:first-child {
      color: ${({ theme }) => theme.color.primary};
    }

    small {
      display: block;
      margin-top: 2px;
      font-size: ${({ theme }) => theme.fontSize.xs};
      font-weight: ${({ theme }) => theme.fontWeight.regular};
      color: ${({ theme }) => theme.color.textMuted};
    }
  }
`;

const MenuText = styled.span`
  flex: 1;
  min-width: 0;
`;

const Chevron = styled(CaretRight)`
  display: none;
  flex: none;
  color: ${({ theme }) => theme.color.textMuted};

  @media (max-width: calc(${({ theme }) => theme.bp.md} - 0.02px)) {
    display: block;
  }
`;

const BackLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.space.xs};
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.sm};
  text-decoration: none;

  &:hover {
    color: ${({ theme }) => theme.color.text};
  }
`;

const Header = styled.header`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.lg};
  flex-wrap: wrap;
`;

const HeaderText = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.xs};
`;

const Slot = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.space.sm};

  &:empty {
    display: none;
  }
`;

const Heading = styled.h2`
  font-size: ${({ theme }) => theme.fontSize.xl};
  font-weight: ${({ theme }) => theme.fontWeight.black};
  letter-spacing: -0.02em;
  line-height: ${({ theme }) => theme.lineHeight.tight};
`;

const Lede = styled.p`
  color: ${({ theme }) => theme.color.textMuted};
  font-size: ${({ theme }) => theme.fontSize.md};
`;

/* The longer "how it works" note stays one click away. */
const HowItWorks = styled.details`
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};

  summary {
    display: inline-flex;
    align-items: center;
    gap: ${({ theme }) => theme.space.xs};
    cursor: pointer;
    color: ${({ theme }) => theme.color.primary};
    font-weight: ${({ theme }) => theme.fontWeight.semibold};
    list-style: none;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  p {
    margin-top: ${({ theme }) => theme.space.sm};
    max-width: 70ch;
    line-height: ${({ theme }) => theme.lineHeight.normal};
  }
`;

export function Settings() {
  const t = useT();
  const me = useMe();
  const [params] = useSearchParams();
  const phone = useMediaQuery(`(max-width: ${MD_PX - 0.02}px)`);
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  const isAdmin = !!me.data?.is_admin;
  const sections = SECTIONS.filter((s) => s.id !== "admin" || isAdmin);
  const raw = params.get("section");
  const requested = sections.find((s) => s.id === raw)?.id ?? null;
  // Admin is only reachable by admins: anyone else (or a typo) gets Plano.
  const current: SettingsSection | null = requested ?? (phone ? null : "plan");

  const menu = (
    <Menu aria-label={t("settings.menu.label")}>
      {GROUPS.map((g) => {
        const items = sections.filter((s) => s.group === g);
        if (items.length === 0) return null;
        return (
          <Fragment key={g}>
            <GroupLabel>{t(`settings.menu.groups.${g}`)}</GroupLabel>
            {items.map((s) => {
              const SectionIcon = SECTION_ICON[s.id];
              return (
                <MenuLink
                  key={s.id}
                  to={settingsPath(s.id)}
                  aria-current={current === s.id ? "page" : undefined}
                >
                  <SectionIcon size={20} aria-hidden />
                  <MenuText>
                    {t(`settings.menu.sections.${s.id}`)}
                    <small>{t(`settings.menu.hints.${s.id}`)}</small>
                  </MenuText>
                  <Chevron size={16} aria-hidden />
                </MenuLink>
              );
            })}
          </Fragment>
        );
      })}
    </Menu>
  );

  // Phone, no section: the menu is the page.
  if (phone && current === null) {
    return (
      <Stack $gap="lg">
        <PageTitle>{t("settings.title")}</PageTitle>
        {menu}
      </Stack>
    );
  }

  const section = current ?? "plan";
  return (
    <Stack $gap="lg">
      {phone ? (
        <BackLink to={settingsPath()}>
          <CaretLeft size={14} aria-hidden /> {t("settings.menu.back")}
        </BackLink>
      ) : (
        <PageTitle>{t("settings.title")}</PageTitle>
      )}
      <Layout>
        {!phone && menu}
        <Stack $gap="xl">
          <Header>
            <HeaderText>
              <Heading>{t(`settings.menu.sections.${section}`)}</Heading>
              <Lede>{t(`settings.menu.hints.${section}`)}</Lede>
              <HowItWorks>
                <summary>
                  <Info size={16} aria-hidden /> {t("settings.menu.howItWorks")}
                </summary>
                <p>{t(`settings.menu.help.${section}`)}</p>
              </HowItWorks>
            </HeaderText>
            <Slot ref={setSlot} />
          </Header>
          <HeaderSlot.Provider value={slot}>
            <SectionBody key={section} id={section} />
          </HeaderSlot.Provider>
        </Stack>
      </Layout>
    </Stack>
  );
}

// theme.bp.md is 48em; media queries in JS need pixels.
const MD_PX = 48 * 16;
