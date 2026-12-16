import { defineNs } from "../types";

export default defineNs({
  en: {
    title: "Budget",
    loading: "Loading budget…",
    couldNotSave: "Could not save",
    nothingToCopy: "Nothing to copy",
    copyLastMonth: "Copy last month",
    save: "Save budget",
    rolledOver: "+{amount} rolled over",
    budgetFor: "{name} budget",
    rolloverFor: "{name} rollover",
    roll: "roll",
    rollHint: "Carry what's left into next month",
    hideUnused: "Hide unused categories",
    showUnused: {
      one: "Show {count} unused category",
      other: "Show {count} unused categories",
    },
    spentOf: "{spent} of {budget}",
  },
  "pt-BR": {
    title: "Orçamento",
    loading: "Carregando orçamento…",
    couldNotSave: "Não foi possível salvar",
    nothingToCopy: "Nada para copiar",
    copyLastMonth: "Copiar mês passado",
    save: "Salvar orçamento",
    rolledOver: "+{amount} do mês anterior",
    budgetFor: "Orçamento de {name}",
    rolloverFor: "Levar o saldo de {name}",
    roll: "levar",
    rollHint: "Levar o que sobrar para o próximo mês",
    hideUnused: "Esconder categorias sem uso",
    showUnused: {
      one: "Mostrar {count} categoria sem uso",
      other: "Mostrar {count} categorias sem uso",
    },
    spentOf: "{spent} de {budget}",
  },
});
