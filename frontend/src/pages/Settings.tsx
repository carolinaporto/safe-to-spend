import { PencilSimple, Plus, TrashSimple } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import styled from "styled-components";

import { DecimalInput } from "../components/DecimalInput";
import { LocaleSwitch } from "../components/LocaleSwitch";
import { ThemeSwitch } from "../components/ThemeSwitch";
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
  Num,
  PageTitle,
  Row,
  Select,
  Stack,
  Table,
  TableScroll,
  Td,
  Th,
} from "../components/ui";
import { useT, type TKey } from "../i18n";
import { errorMessage } from "../i18n/errors";
import { formatDate, formatMoney } from "../lib/format";
import { useMeta } from "../lib/meta";
import {
  useAccounts,
  useCategories,
  useDeleteAccount,
  useDeleteCategory,
  useDeleteMerchantRule,
  useDeleteRecurringRule,
  useMerchantRules,
  usePeople,
  usePlanConfig,
  useRecurringRules,
  useRunRecurringRule,
  useSaveAccount,
  useSaveCategory,
  useSaveMerchantRule,
  useSavePlanConfig,
  useSaveRecurringRule,
} from "../lib/queries";
import type {
  Account,
  CategoryNature,
  CommittedCost,
  RecurringFrequency,
  RecurringRule,
} from "../lib/types";

const NATURES: CategoryNature[] = [
  "essential",
  "discretionary",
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
  fee: "settings.categories.help.fee",
  income: "settings.categories.help.income",
};

const NATURE_LABEL: Record<CategoryNature, TKey> = {
  essential: "common.nature.essential",
  discretionary: "common.nature.discretionary",
  setup: "common.nature.setup",
  fee: "common.nature.fee",
  income: "common.nature.income",
};

const ACCOUNT_KINDS = ["checking", "savings", "credit_card", "cash", "external"] as const;
type AccountKindKey = (typeof ACCOUNT_KINDS)[number];
const KIND_LABEL: Record<AccountKindKey, TKey> = {
  checking: "settings.accounts.kinds.checking",
  savings: "settings.accounts.kinds.savings",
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

const SectionTitle = styled(CardTitle)``;

const AddForm = styled.form`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.75rem), 1fr));
  gap: ${({ theme }) => theme.space.sm};
  align-items: end;
`;

const CostRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 7.5rem 10rem auto;
  gap: ${({ theme }) => theme.space.sm};
  align-items: center;

  @media (max-width: ${({ theme }) => theme.bp.sm}) {
    grid-template-columns: 1fr 1fr;
  }
`;

const NatureGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
`;

const NatureLabel = styled.span<{ $nature: CategoryNature }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-size: ${({ theme }) => theme.fontSize.xs};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: ${({ theme, $nature }) => theme.nature[$nature]};
`;

const NatureHint = styled.p`
  grid-column: 1 / -1;
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme }) => theme.color.textMuted};
  max-width: 62ch;
  margin-top: ${({ theme }) => theme.space.xxs};
`;

const CategoryName = styled.span<{ $archived: boolean }>`
  opacity: ${({ $archived }) => ($archived ? 0.5 : 1)};
  text-decoration: ${({ $archived }) =>
    $archived ? "line-through" : "none"};
`;

const ChipButton = styled.button<{ $danger?: boolean }>`
  background: none;
  border: none;
  cursor: pointer;
  font-size: ${({ theme }) => theme.fontSize.xs};
  color: ${({ theme, $danger }) =>
    $danger ? theme.color.danger : theme.color.textMuted};

  &:hover {
    color: ${({ theme, $danger }) =>
      $danger ? theme.color.danger : theme.color.text};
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
      <SectionTitle>{t("settings.appearance.title")}</SectionTitle>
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

const BLANK_ACCOUNT = {
  name: "",
  institution: "",
  kind: "checking",
  currency: "USD",
  opening_balance: "0",
  opening_date: today(),
  statement_day: "",
  due_day: "",
  owner_person_id: "",
};

function AccountsSection() {
  const t = useT();
  const accounts = useAccounts();
  const people = usePeople();
  const save = useSaveAccount();
  const remove = useDeleteAccount();
  const meta = useMeta();
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState(BLANK_ACCOUNT);

  function startEdit(a: Account) {
    setEditingId(a.id);
    setDraft({
      name: a.name,
      institution: a.institution,
      kind: a.kind,
      currency: a.currency,
      opening_balance: a.opening_balance,
      opening_date: a.opening_date.slice(0, 10),
      statement_day: a.statement_day ? String(a.statement_day) : "",
      due_day: a.due_day ? String(a.due_day) : "",
      owner_person_id: a.owner_person_id ? String(a.owner_person_id) : "",
    });
    setError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(BLANK_ACCOUNT);
    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const body: Record<string, unknown> = {
      name: draft.name,
      institution: draft.institution,
      opening_balance: draft.opening_balance.trim() || "0",
      opening_date: draft.opening_date,
      statement_day: draft.statement_day ? Number(draft.statement_day) : null,
      due_day: draft.due_day ? Number(draft.due_day) : null,
      owner_person_id:
        draft.kind === "external" && draft.owner_person_id
          ? Number(draft.owner_person_id)
          : null,
    };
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
        setDraft(BLANK_ACCOUNT);
      }
    } catch (err) {
      setError(err ? errorMessage(err) : t("settings.couldNotSave"));
    }
  }

  async function del(id: number) {
    setError(null);
    try {
      await remove.mutateAsync(id);
    } catch (err) {
      setError(err ? errorMessage(err) : t("settings.couldNotDelete"));
    }
  }

  return (
    <Section>
      <SectionTitle>{t("settings.accounts.title")}</SectionTitle>

      <TableScroll>
        <Table>
          <thead>
            <tr>
              <Th>{t("settings.accounts.name")}</Th>
              <Th>{t("settings.accounts.institution")}</Th>
              <Th>{t("settings.accounts.kind")}</Th>
              <Th>{t("settings.accounts.currency")}</Th>
              <Th $align="right">{t("settings.accounts.balance")}</Th>
              <Th>{t("settings.accounts.active")}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {(accounts.data ?? []).map((a) => (
              <tr key={a.id}>
                <Td>{a.name}</Td>
                <Td>{a.institution || "—"}</Td>
                <Td>
                  {kindLabel(a.kind)
                    ? t(kindLabel(a.kind) as TKey)
                    : a.kind.replace("_", " ")}
                </Td>
                <Td>
                  <Num>{a.currency}</Num>
                </Td>
                <Td $align="right">
                  <Num>{formatMoney(a.balance, a.currency)}</Num>
                </Td>
                <Td>
                  <input
                    type="checkbox"
                    aria-label={t("settings.accounts.activeFor", { name: a.name })}
                    checked={a.is_active}
                    onChange={(e) =>
                      save.mutate({ id: a.id, is_active: e.target.checked })
                    }
                  />
                </Td>
                <Td>
                  <Row $gap="xs">
                    <GhostButton
                      type="button"
                      disabled={meta.demo_mode}
                      onClick={() => startEdit(a)}
                      aria-label={t("settings.accounts.editFor", { name: a.name })}
                    >
                      <PencilSimple size={14} />
                    </GhostButton>
                    <GhostButton
                      type="button"
                      disabled={meta.demo_mode}
                      onClick={() => del(a.id)}
                      aria-label={t("settings.accounts.deleteFor", { name: a.name })}
                    >
                      <TrashSimple size={14} />
                    </GhostButton>
                  </Row>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>

      {editingId !== null && (
        <strong>{t("settings.accounts.editing", { id: editingId })}</strong>
      )}
      <AddForm onSubmit={submit}>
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
          <FieldLabel>{t("settings.accounts.openingBalance")}</FieldLabel>
          <DecimalInput
            value={draft.opening_balance}
            onChange={(e) =>
              setDraft({ ...draft, opening_balance: e.target.value })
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
        <Button type="submit" disabled={save.isPending}>
          <Plus size={16} />{" "}
          {editingId !== null
            ? t("settings.saveChanges")
            : t("settings.accounts.add")}
        </Button>
        {editingId !== null && (
          <GhostButton type="button" onClick={cancelEdit}>
            {t("common.cancel")}
          </GhostButton>
        )}
      </AddForm>
      {error && <ErrorText>{error}</ErrorText>}
    </Section>
  );
}

function CategoriesSection() {
  const t = useT();
  const categories = useCategories();
  const save = useSaveCategory();
  const remove = useDeleteCategory();
  const meta = useMeta();
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", nature: "essential" });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({ ...draft });
      setDraft({ ...draft, name: "" });
    } catch (err) {
      setError(err ? errorMessage(err) : t("settings.couldNotSave"));
    }
  }

  async function del(id: number) {
    setError(null);
    try {
      await remove.mutateAsync(id);
    } catch (err) {
      setError(err ? errorMessage(err) : t("settings.couldNotDelete"));
    }
  }

  return (
    <Section>
      <SectionTitle>{t("settings.categories.title")}</SectionTitle>
      <Stack $gap="md">
        {NATURES.map((nature) => {
          const inNature = (categories.data ?? []).filter(
            (c) => c.nature === nature,
          );
          if (inNature.length === 0) return null;
          return (
            <NatureGroup key={nature}>
              <NatureLabel $nature={nature}>{t(NATURE_LABEL[nature])}</NatureLabel>
              <NatureHint>{t(NATURE_HELP[nature])}</NatureHint>
              <Row $gap="sm">
                {inNature.map((c) => (
                  <Badge key={c.id}>
                    <CategoryName $archived={c.is_archived}>
                      {c.name}
                    </CategoryName>
                    <ChipButton
                      type="button"
                      aria-label={t("settings.categories.toggleArchive", { name: c.name })}
                      onClick={() =>
                        save.mutate({
                          id: c.id,
                          is_archived: !c.is_archived,
                        })
                      }
                    >
                      {c.is_archived
                        ? t("settings.categories.restore")
                        : t("settings.categories.archive")}
                    </ChipButton>
                    {!meta.demo_mode && (
                      <ChipButton
                        type="button"
                        $danger
                        aria-label={t("settings.categories.deleteFor", { name: c.name })}
                        onClick={() => del(c.id)}
                      >
                        ×
                      </ChipButton>
                    )}
                  </Badge>
                ))}
              </Row>
            </NatureGroup>
          );
        })}
      </Stack>

      <AddForm onSubmit={add}>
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
        <Button type="submit" disabled={save.isPending}>
          <Plus size={16} /> {t("settings.categories.add")}
        </Button>
        <NatureHint>
          {t(NATURE_HELP[draft.nature as CategoryNature])}
        </NatureHint>
      </AddForm>
      {error && <ErrorText>{error}</ErrorText>}
    </Section>
  );
}

function PlanSection() {
  const t = useT();
  const { data } = usePlanConfig();
  const save = useSavePlanConfig();
  const meta = useMeta();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    academic_year_start: "",
    academic_year_end: "",
    emergency_reserve_usd: "",
  });
  const [costs, setCosts] = useState<CommittedCost[]>([]);

  useEffect(() => {
    if (!data) return;
    setForm({
      academic_year_start: data.academic_year_start,
      academic_year_end: data.academic_year_end,
      emergency_reserve_usd: data.emergency_reserve_usd,
    });
    setCosts(data.committed_costs);
  }, [data]);

  async function persist(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.academic_year_start || !form.academic_year_end) {
      setError(t("settings.plan.bothDates"));
      return;
    }
    try {
      await save.mutateAsync({
        academic_year_start: form.academic_year_start,
        academic_year_end: form.academic_year_end,
        emergency_reserve_usd: form.emergency_reserve_usd.trim() || "0",
        committed_costs: costs.filter(
          (c) => c.label.trim() && c.amount_usd.trim() && c.due_date,
        ),
      });
    } catch (err) {
      setError(err ? errorMessage(err) : t("settings.couldNotSave"));
    }
  }

  if (!data) return null;

  return (
    <Section as="form" onSubmit={persist}>
      <SectionTitle>{t("settings.plan.title")}</SectionTitle>
      <AddForm as="div">
        <Field>
          <FieldLabel>{t("settings.plan.yearStart")}</FieldLabel>
          <Input
            type="date"
            disabled={meta.demo_mode}
            value={form.academic_year_start}
            onChange={(e) =>
              setForm({ ...form, academic_year_start: e.target.value })
            }
          />
        </Field>
        <Field>
          <FieldLabel>{t("settings.plan.yearEnd")}</FieldLabel>
          <Input
            type="date"
            disabled={meta.demo_mode}
            value={form.academic_year_end}
            onChange={(e) =>
              setForm({ ...form, academic_year_end: e.target.value })
            }
          />
        </Field>
        <Field>
          <FieldLabel>{t("settings.plan.reserve")}</FieldLabel>
          <DecimalInput
            disabled={meta.demo_mode}
            value={form.emergency_reserve_usd}
            onChange={(e) =>
              setForm({ ...form, emergency_reserve_usd: e.target.value })
            }
          />
        </Field>
      </AddForm>

      <div>
        <FieldLabel as="span">{t("settings.plan.committed")}</FieldLabel>
        <Stack $gap="sm">
          {costs.map((cost, i) => (
            <CostRow key={i}>
              <Input
                placeholder={t("settings.plan.label")}
                disabled={meta.demo_mode}
                value={cost.label}
                onChange={(e) =>
                  setCosts(
                    costs.map((c, j) =>
                      j === i ? { ...c, label: e.target.value } : c,
                    ),
                  )
                }
              />
              <DecimalInput
                placeholder={t("settings.plan.amountUsd")}
                disabled={meta.demo_mode}
                value={cost.amount_usd}
                onChange={(e) =>
                  setCosts(
                    costs.map((c, j) =>
                      j === i ? { ...c, amount_usd: e.target.value } : c,
                    ),
                  )
                }
              />
              <Input
                type="date"
                disabled={meta.demo_mode}
                value={cost.due_date}
                onChange={(e) =>
                  setCosts(
                    costs.map((c, j) =>
                      j === i ? { ...c, due_date: e.target.value } : c,
                    ),
                  )
                }
              />
              {!meta.demo_mode && (
                <GhostButton
                  type="button"
                  aria-label={t("settings.plan.removeCost")}
                  onClick={() => setCosts(costs.filter((_, j) => j !== i))}
                >
                  <TrashSimple size={14} />
                </GhostButton>
              )}
            </CostRow>
          ))}
          {!meta.demo_mode && (
            <GhostButton
              type="button"
              onClick={() =>
                setCosts([
                  ...costs,
                  { label: "", amount_usd: "", due_date: form.academic_year_end },
                ])
              }
            >
              <Plus size={14} /> {t("settings.plan.addCost")}
            </GhostButton>
          )}
        </Stack>
      </div>

      {error && <ErrorText>{error}</ErrorText>}
      {!meta.demo_mode && (
        <Row>
          <Button type="submit" disabled={save.isPending}>
            {t("settings.plan.save")}
          </Button>
        </Row>
      )}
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
  const [error, setError] = useState<string | null>(null);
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
    } catch (err) {
      setError(err ? errorMessage(err) : t("settings.couldNotSave"));
    }
  }

  return (
    <Section>
      <SectionTitle>{t("settings.merchant.title")}</SectionTitle>
      <Muted>{t("settings.merchant.intro")}</Muted>

      <TableScroll>
        <Table>
          <thead>
            <tr>
              <Th>{t("settings.merchant.pattern")}</Th>
              <Th>{t("settings.merchant.match")}</Th>
              <Th>{t("settings.merchant.category")}</Th>
              <Th>{t("settings.merchant.cleanName")}</Th>
              <Th $align="right">{t("settings.merchant.priority")}</Th>
              <Th $align="right">{t("settings.merchant.hits")}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {(rules.data ?? []).map((r) => (
              <tr key={r.id}>
                <Td>
                  <Num>{r.pattern}</Num>
                </Td>
                <Td>
                  {r.match_type === "regex"
                    ? t("settings.merchant.regex")
                    : t("settings.merchant.contains")}
                </Td>
                <Td>{r.category_id ? catName.get(r.category_id) : "—"}</Td>
                <Td>{r.merchant_clean || "—"}</Td>
                <Td $align="right">
                  <Num>{r.priority}</Num>
                </Td>
                <Td $align="right">
                  <Num>{r.hit_count}</Num>
                </Td>
                <Td>
                  <GhostButton
                    type="button"
                    disabled={meta.demo_mode}
                    aria-label={t("settings.merchant.deleteFor", { pattern: r.pattern })}
                    onClick={() => remove.mutate(r.id)}
                  >
                    <TrashSimple size={14} />
                  </GhostButton>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>

      {!meta.demo_mode && (
        <AddForm onSubmit={add}>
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
              <option value="contains">{t("settings.merchant.contains")}</option>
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
          <Button type="submit" disabled={save.isPending}>
            <Plus size={16} /> {t("settings.merchant.add")}
          </Button>
        </AddForm>
      )}
      {error && <ErrorText>{error}</ErrorText>}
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
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    account_id: "",
    category_id: "",
    amount: "",
    currency: "USD",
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
    setDraft({
      name: "",
      account_id: "",
      category_id: "",
      amount: "",
      currency: "USD",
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
        setDraft({ ...draft, name: "", amount: "" });
      }
    } catch (err) {
      setError(err ? errorMessage(err) : t("settings.couldNotSave"));
    }
  }

  return (
    <Section>
      <SectionTitle>{t("settings.recurring.title")}</SectionTitle>
      <Muted>{t("settings.recurring.intro")}</Muted>

      <TableScroll>
        <Table>
          <thead>
            <tr>
              <Th>{t("settings.recurring.name")}</Th>
              <Th>{t("settings.recurring.account")}</Th>
              <Th>{t("settings.recurring.category")}</Th>
              <Th $align="right">{t("settings.recurring.amount")}</Th>
              <Th>{t("settings.recurring.every")}</Th>
              <Th>{t("settings.recurring.lastRun")}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {(rules.data ?? []).map((r) => (
              <tr key={r.id}>
                <Td>
                  {r.name}
                  {r.is_income ? ` ${t("settings.recurring.incomeTag")}` : ""}
                </Td>
                <Td>{accountName.get(r.account_id) ?? "—"}</Td>
                <Td>{r.category_id ? catName.get(r.category_id) : "—"}</Td>
                <Td $align="right">
                  <Num>{formatMoney(r.amount, r.currency)}</Num>
                </Td>
                <Td>
                  {r.frequency === "monthly"
                    ? t("settings.recurring.monthlyDay", { day: r.day_of_month })
                    : t(FREQ_LABEL[r.frequency])}
                </Td>
                <Td>
                  {r.last_generated_date ? (
                    <Num>{formatDate(r.last_generated_date)}</Num>
                  ) : (
                    t("settings.recurring.never")
                  )}
                </Td>
                <Td>
                  {!meta.demo_mode && (
                    <Row $gap="sm">
                      <GhostButton
                        type="button"
                        aria-label={t("settings.recurring.editFor", { name: r.name })}
                        onClick={() => startEdit(r)}
                      >
                        <PencilSimple size={14} />
                      </GhostButton>
                      <GhostButton
                        type="button"
                        onClick={() => run.mutate(r.id)}
                        disabled={run.isPending}
                      >
                        {t("settings.recurring.runNow")}
                      </GhostButton>
                      <GhostButton
                        type="button"
                        aria-label={t("settings.recurring.deleteFor", { name: r.name })}
                        onClick={() => remove.mutate(r.id)}
                      >
                        <TrashSimple size={14} />
                      </GhostButton>
                    </Row>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>

      {editingId !== null && <strong>{t("settings.recurring.editing", { id: editingId })}</strong>}
      {!meta.demo_mode && (
        <AddForm onSubmit={submit}>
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
          <Button type="submit" disabled={save.isPending}>
            <Plus size={16} />{" "}
            {editingId !== null
              ? t("settings.saveChanges")
              : t("settings.recurring.add")}
          </Button>
          {editingId !== null && (
            <GhostButton type="button" onClick={cancelEdit}>
              {t("common.cancel")}
            </GhostButton>
          )}
        </AddForm>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </Section>
  );
}

export function Settings() {
  const t = useT();
  return (
    <Stack $gap="xl">
      <PageTitle>{t("settings.title")}</PageTitle>
      <AppearanceSection />
      <PlanSection />
      <AccountsSection />
      <RecurringRulesSection />
      <CategoriesSection />
      <MerchantRulesSection />
    </Stack>
  );
}
