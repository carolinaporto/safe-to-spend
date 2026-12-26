import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import styled from "styled-components";
import { z } from "zod";

import { t, tMaybe, useT } from "../i18n";
import { errorMessage } from "../i18n/errors";
import { ApiError } from "../lib/api";
import { forPicking } from "../lib/categoryOrder";
import {
  useAccounts,
  useCategories,
  useCreateTransaction,
  usePeople,
} from "../lib/queries";
import {
  decimalSeparator,
  formatDecimal,
  formatMoney,
  getBaseCurrency,
  localISODate,
} from "../lib/format";
import { useMediaQuery } from "../lib/useMediaQuery";
import {
  centsToAmount,
  DecimalInput,
  normalizeDecimalInput,
  pressCentsKey,
} from "./DecimalInput";
import {
  Button,
  Card,
  CardTitle,
  ErrorText,
  Field,
  FieldLabel,
  Input,
  Muted,
  Select,
  Stack,
} from "./ui";
import { useToast } from "./Toast";

const today = () => localISODate();

const schema = z.object({
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "add.amountInvalid"),
  currency: z.enum(["USD", "BRL"]),
  account_id: z.coerce.number().int().positive("add.pickAccount"),
  kind: z.enum(["expense", "income"]),
  merchant: z.string(),
  category_id: z.string(),
  date: z.string().min(1),
});

type FormValues = z.output<typeof schema>;
type FormInput = z.input<typeof schema>;

const Amount = styled(DecimalInput)<{ $big: boolean }>`
  font-family: ${({ theme }) => theme.font.mono};
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: -0.04em;
  text-align: ${({ $big }) => ($big ? "right" : "center")};
  padding: ${({ theme }) => theme.space.md};

  && {
    font-size: ${({ theme, $big }) => ($big ? "3.25rem" : theme.fontSize.xl)};
    min-height: ${({ $big }) => ($big ? "5rem" : "2.75rem")};
  }

  ${({ $big }) =>
    $big &&
    `
    border-color: transparent;
    background: transparent;
    padding-right: 0;
  `}
`;

const AmountRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.md};
`;

const Segmented = styled.div`
  display: inline-grid;
  grid-auto-flow: column;
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.md};
  overflow: hidden;
  flex: none;

  label {
    position: relative;
    display: grid;
    place-items: center;
    min-width: 3.25rem;
    min-height: 2.5rem;
    padding: 0 ${({ theme }) => theme.space.sm};
    font-family: ${({ theme }) => theme.font.mono};
    font-size: ${({ theme }) => theme.fontSize.sm};
    font-weight: ${({ theme }) => theme.fontWeight.bold};
    color: ${({ theme }) => theme.color.textMuted};
    cursor: pointer;
  }

  input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  label:has(input:checked) {
    background: ${({ theme }) => theme.color.text};
    color: ${({ theme }) => theme.color.bg};
  }

  label:has(input:focus-visible) {
    outline: 2px solid ${({ theme }) => theme.color.focusRing};
    outline-offset: -2px;
  }
`;

const Pad = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1px;
  margin: 0 -${({ theme }) => theme.space.lg};
  background: ${({ theme }) => theme.color.borderSoft};
  border-top: 1px solid ${({ theme }) => theme.color.borderSoft};
  border-bottom: 1px solid ${({ theme }) => theme.color.borderSoft};

  button {
    height: 3.25rem;
    border: 0;
    background: ${({ theme }) => theme.color.surface};
    color: ${({ theme }) => theme.color.text};
    font-family: ${({ theme }) => theme.font.mono};
    font-size: 1.375rem;
    cursor: pointer;
    touch-action: manipulation;
  }

  button:active {
    background: ${({ theme }) => theme.color.surfaceRaised};
  }
`;


// No separator key: the amount fills in from the cents, like a bank app.
const PAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"];

const KindToggle = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: ${({ theme }) => theme.space.sm};
`;

const KindOption = styled.button<{ $active: boolean }>`
  padding: ${({ theme }) => theme.space.sm};
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid
    ${({ theme, $active }) =>
      $active ? theme.color.primary : theme.color.border};
  background: ${({ theme, $active }) =>
    $active ? theme.color.surfaceRaised : "transparent"};
  color: ${({ theme, $active }) =>
    $active ? theme.color.text : theme.color.textMuted};
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  font-size: ${({ theme }) => theme.fontSize.sm};
  cursor: pointer;
`;

const SheetForm = styled.div``;

const DateCat = styled.div<{ $two: boolean }>`
  display: grid;
  grid-template-columns: ${({ $two }) =>
    $two ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)"};
  gap: ${({ theme }) => theme.space.md};
`;

const Title = styled(CardTitle)`
  margin-bottom: ${({ theme }) => theme.space.md};
`;

const SplitBox = styled.div`
  border: 1px solid ${({ theme }) => theme.color.border};
  border-radius: ${({ theme }) => theme.radius.md};
  padding: ${({ theme }) => theme.space.md};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.space.sm};
`;

const SplitHead = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.sm};
  color: ${({ theme }) => theme.color.textMuted};
`;

const LinkButton = styled.button`
  border: none;
  background: none;
  padding: 0;
  color: ${({ theme }) => theme.color.primary};
  font-size: ${({ theme }) => theme.fontSize.sm};
  cursor: pointer;
`;

const SplitRow = styled.label`
  display: grid;
  grid-template-columns: auto 1fr 6rem;
  align-items: center;
  gap: ${({ theme }) => theme.space.sm};
  font-size: ${({ theme }) => theme.fontSize.sm};
`;

const MyShare = styled.div<{ $bad: boolean }>`
  font-size: ${({ theme }) => theme.fontSize.sm};
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  color: ${({ theme, $bad }) =>
    $bad ? theme.color.danger : theme.color.text};
`;

export function AddTransactionForm({
  variant = "card",
  onSaved,
  defaultKind = "expense",
}: {
  /** Starts as an expense (default) or as income ("+ Gasto" menu → Entrada). */
  defaultKind?: "expense" | "income";
  /** "card" = inline panel; "sheet" = inside the quick-add sheet. */
  variant?: "card" | "sheet";
  onSaved?: () => void;
} = {}) {
  useT(); // re-render on locale change
  const sheet = variant === "sheet";
  // Touch screens get the on-screen number pad instead of the keyboard.
  const touch = useMediaQuery("(pointer: coarse)");
  const showPad = sheet && touch;
  const accounts = useAccounts();
  const categories = useCategories();
  const people = usePeople();
  const create = useCreateTransaction();
  const toast = useToast();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: "",
      currency: getBaseCurrency() as "USD" | "BRL",
      account_id: 0,
      kind: defaultKind,
      merchant: "",
      category_id: "",
      date: today(),
    },
  });

  const currency = watch("currency");
  const kind = watch("kind");
  const accountId = Number(watch("account_id"));
  const amountStr = watch("amount");

  // person_id -> that person's share as a string
  const [splitWith, setSplitWith] = useState<Record<number, string>>({});

  const personName = useMemo(() => {
    const m = new Map<number, string>();
    for (const p of people.data ?? []) m.set(p.id, p.name);
    return m;
  }, [people.data]);

  const accountsForCurrency = useMemo(
    () =>
      (accounts.data ?? []).filter(
        (a) =>
          a.currency === currency &&
          a.is_active &&
          (a.is_owned || a.owner_person_id != null),
      ),
    [accounts.data, currency],
  );

  // Someone else's card with no owner set can't be used here (we wouldn't
  // know who you owe) — point the user at Settings instead of hiding it.
  const ownerlessExternal = useMemo(
    () =>
      (accounts.data ?? []).filter(
        (a) =>
          a.currency === currency &&
          a.is_active &&
          !a.is_owned &&
          a.owner_person_id == null,
      ),
    [accounts.data, currency],
  );

  const selectedAccount = useMemo(
    () => (accounts.data ?? []).find((a) => a.id === accountId),
    [accounts.data, accountId],
  );
  const external =
    selectedAccount != null &&
    !selectedAccount.is_owned &&
    selectedAccount.owner_person_id != null;
  const ownerId = selectedAccount?.owner_person_id ?? null;

  const splitters = useMemo(
    () =>
      (people.data ?? []).filter(
        (p) => p.role !== "me" && p.id !== ownerId,
      ),
    [people.data, ownerId],
  );

  // Leaving an external account clears the split.
  useEffect(() => {
    if (!external) setSplitWith({});
  }, [external]);

  const amountNum = Number.parseFloat(amountStr || "0") || 0;
  const splitTotal = Object.values(splitWith).reduce(
    (s, v) => s + (Number.parseFloat(v || "0") || 0),
    0,
  );
  const myShare = amountNum - splitTotal;

  function splitEvenly() {
    const ids = Object.keys(splitWith).map(Number);
    if (!ids.length || !amountNum) return;
    const per = (amountNum / (ids.length + 1)).toFixed(2);
    setSplitWith(Object.fromEntries(ids.map((id) => [id, per])));
  }

  function toggleSplitter(id: number, on: boolean) {
    setSplitWith((s) => {
      const next = { ...s };
      if (on) next[id] = "";
      else delete next[id];
      return next;
    });
  }

  const categoriesForKind = useMemo(() => {
    const list = forPicking((categories.data ?? []).filter((c) => !c.is_archived));
    return kind === "income"
      ? list.filter((c) => c.nature === "income")
      : list.filter((c) => c.nature !== "income");
  }, [categories.data, kind]);

  async function onSubmit(values: FormValues) {
    const shares = Object.entries(splitWith)
      .map(([pid, amt]) => ({
        person_id: Number(pid),
        share_amount_usd: amt,
      }))
      .filter((s) => Number.parseFloat(s.share_amount_usd || "0") > 0);

    if (external && splitTotal > amountNum + 0.001) {
      toast.error(t("add.splitTooMuch"));
      return;
    }

    try {
      await create.mutateAsync({
        amount: values.amount,
        account_id: values.account_id,
        kind: external ? "expense" : values.kind,
        merchant_clean: values.merchant.trim() || null,
        category_id: values.category_id ? Number(values.category_id) : null,
        date: values.date,
        ...(external
          ? {
              external_treatment: "owe",
              owed_to_person_id: ownerId,
              shares,
            }
          : {}),
      });
      reset({ ...values, amount: "", merchant: "", category_id: "" });
      setSplitWith({});
      if (onSaved) {
        toast.success(t("add.added"));
        onSaved();
      }
    } catch (err) {
      // The query client already toasts the failure; keep an inline note too.
      if (err instanceof ApiError) toast.error(errorMessage(err));
    }
  }

  // On touch screens the amount is keyed in cents (pad or phone keyboard), so
  // there is no comma-or-dot to get wrong. The figure is a display in the
  // UI's separators; the form value itself stays "12.50".
  const amountField = showPad ? (
    <>
      <input type="hidden" {...register("amount")} />
      <Amount
        as="output"
        $big
        aria-label={t("add.amount")}
        aria-live="polite"
        style={amountStr ? undefined : { opacity: 0.4 }}
      >
        {amountStr ? formatDecimal(amountStr) : `0${decimalSeparator()}00`}
      </Amount>
    </>
  ) : touch ? (
    <>
      <input type="hidden" {...register("amount")} />
      <Amount
        $big={sheet}
        inputMode="numeric"
        placeholder={`0${decimalSeparator()}00`}
        aria-label={t("add.amount")}
        autoComplete="off"
        value={amountStr ? formatDecimal(amountStr) : ""}
        onChange={(e) =>
          setValue("amount", centsToAmount(e.target.value), {
            shouldValidate: isSubmitted,
          })
        }
      />
    </>
  ) : (
    <Amount
      $big={sheet}
      placeholder={`0${decimalSeparator()}00`}
      aria-label={t("add.amount")}
      autoComplete="off"
      {...register("amount")}
    />
  );

  const currencyField = sheet ? (
    <Segmented role="radiogroup" aria-label={t("add.currency")}>
      {(["USD", "BRL"] as const).map((c) => (
        <label key={c}>
          <input type="radio" value={c} {...register("currency")} />
          {c}
        </label>
      ))}
    </Segmented>
  ) : (
    <Field>
      <FieldLabel htmlFor="add-currency">{t("add.currency")}</FieldLabel>
      <Select id="add-currency" {...register("currency")}>
        <option value="USD">USD</option>
        <option value="BRL">BRL</option>
      </Select>
    </Field>
  );

  const Wrapper = sheet ? SheetForm : Card;

  return (
    <Wrapper as="form" onSubmit={handleSubmit(onSubmit)}>
      {!sheet && <Title>{t("add.title")}</Title>}
      <Stack $gap="md">
        <Field>
          {sheet ? (
            <AmountRow>
              {currencyField}
              {amountField}
            </AmountRow>
          ) : (
            amountField
          )}
          {errors.amount && <ErrorText>{tMaybe(errors.amount.message)}</ErrorText>}
        </Field>

        {showPad && (
          <Pad aria-label={t("add.numberPad")}>
            {PAD_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                aria-label={k === "⌫" ? t("add.deleteKey") : k}
                onClick={() =>
                  setValue("amount", pressCentsKey(amountStr ?? "", k), {
                    shouldValidate: isSubmitted,
                  })
                }
              >
                {k}
              </button>
            ))}
          </Pad>
        )}

        {!external && (
          <KindToggle>
            <KindOption
              type="button"
              $active={kind === "expense"}
              onClick={() => setValue("kind", "expense")}
            >
              {t("add.expense")}
            </KindOption>
            <KindOption
              type="button"
              $active={kind === "income"}
              onClick={() => setValue("kind", "income")}
            >
              {t("add.income")}
            </KindOption>
          </KindToggle>
        )}

        <Field>
          <FieldLabel htmlFor="add-merchant">{t("add.merchant")}</FieldLabel>
          <Input
            id="add-merchant"
            placeholder={t("add.merchantPlaceholder")}
            {...register("merchant")}
          />
        </Field>

        {!sheet && currencyField}

        <Field>
          <FieldLabel htmlFor="add-account">{t("add.account")}</FieldLabel>
          <Select id="add-account" {...register("account_id")}>
            <option value={0}>{t("common.select")}</option>
            {accountsForCurrency.map((a) => (
              <option key={a.id} value={a.id}>
                {a.is_owned || a.owner_person_id == null
                  ? a.name
                  : t("add.theirCard", {
                      account: a.name,
                      person: personName.get(a.owner_person_id) ?? t("add.someone"),
                    })}
              </option>
            ))}
          </Select>
          {errors.account_id && (
            <ErrorText>{tMaybe(errors.account_id.message)}</ErrorText>
          )}
          {ownerlessExternal.map((a) => (
            <Muted key={a.id}>
              {t("add.needsOwner", { account: a.name })}
            </Muted>
          ))}
        </Field>

        {external && ownerId != null && (
          <SplitBox>
            <SplitHead>
              <span>
                {t("add.owe", {
                  person: personName.get(ownerId) ?? t("add.theOwner"),
                  amount: formatMoney(String(amountNum || 0)),
                })}
              </span>
              {Object.keys(splitWith).length > 0 && (
                <LinkButton type="button" onClick={splitEvenly}>
                  {t("add.splitEvenly")}
                </LinkButton>
              )}
            </SplitHead>
            {splitters.length === 0 && (
              <Muted>{t("add.addRoommates")}</Muted>
            )}
            {splitters.map((p) => {
              const on = p.id in splitWith;
              return (
                <SplitRow key={p.id}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) => toggleSplitter(p.id, e.target.checked)}
                  />
                  <span>{p.name}</span>
                  <Input
                    inputMode="decimal"
                    aria-label={t("add.personShare", { person: p.name })}
                    placeholder={`0${decimalSeparator()}00`}
                    disabled={!on}
                    value={splitWith[p.id] ?? ""}
                    onChange={(e) =>
                      setSplitWith((s) => ({
                        ...s,
                        [p.id]: normalizeDecimalInput(e.target.value),
                      }))
                    }
                  />
                </SplitRow>
              );
            })}
            <MyShare $bad={myShare < -0.001}>
              {t("add.yourShare", { amount: formatMoney(myShare.toFixed(2)) })}
            </MyShare>
          </SplitBox>
        )}

        <DateCat $two={sheet}>
        <Field>
          <FieldLabel htmlFor="add-category">{t("add.category")}</FieldLabel>
          <Select id="add-category" {...register("category_id")}>
            <option value="">{t("common.uncategorized")}</option>
            {categoriesForKind.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="add-date">{t("add.date")}</FieldLabel>
          <Input id="add-date" type="date" {...register("date")} />
        </Field>
        </DateCat>

        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? t("common.saving")
            : sheet && amountNum > 0
              ? t("add.submitAmount", { amount: formatMoney(amountNum.toFixed(2), currency) })
              : t("add.submit")}
        </Button>

        {accountsForCurrency.length === 0 && (
          <Muted>{t("add.noAccount", { currency })}</Muted>
        )}
      </Stack>
    </Wrapper>
  );
}
