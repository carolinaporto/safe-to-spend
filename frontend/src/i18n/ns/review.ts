import { defineNs } from "../types";

export default defineNs({
  en: {
    source: { manual: "manual", csv: "imported", api: "synced" },
    heading: "Needs review",
    empty: "Nothing to review — every transaction has a category and a rate.",
    summary: {
      one: "{count} transaction imported without a category, or missing an exchange rate.",
      other: "{count} transactions imported without a category, or missing an exchange rate.",
    },
    categoryFor: "Category for {name}",
    pickCategory: "Pick a category…",
    looksFine: "Looks fine",
    ownTransfers: {
      one: "{count} of these is money between your own accounts: a transfer, not income or spending.",
      other: "{count} of these are money between your own accounts: transfers, not income or spending.",
    },
    markTransfers: "Mark as transfer",
  },
  "pt-BR": {
    source: { manual: "manual", csv: "importado", api: "sincronizado" },
    heading: "Para revisar",
    empty: "Nada para revisar — todo lançamento tem categoria e cotação.",
    summary: {
      one: "{count} lançamento importado sem categoria ou sem cotação.",
      other: "{count} lançamentos importados sem categoria ou sem cotação.",
    },
    categoryFor: "Categoria de {name}",
    pickCategory: "Escolha uma categoria…",
    looksFine: "Está certo",
    ownTransfers: {
      one: "{count} destes é dinheiro entre contas suas: transferência, não é renda nem gasto.",
      other: "{count} destes são dinheiro entre contas suas: transferência, não é renda nem gasto.",
    },
    markTransfers: "Marcar como transferência",
  },
});
