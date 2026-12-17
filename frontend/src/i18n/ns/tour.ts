import { defineNs } from "../types";

export default defineNs({
  en: {
    label: "Tour",
    progress: "{n} of {total}",
    next: "Next",
    back: "Back",
    skip: "Skip tour",
    finish: "Got it",
    restart: "Take the tour again",
    steps: {
      heroPot: {
        title: "Free today",
        body: "What you can spend today and still finish the pot on your end date. It turns red when you're ahead of the pace; the squares show each day of the month.",
      },
      heroMonthly: {
        title: "Free today",
        body: "What's left to spend this month, spread over the days that remain. It turns red when you're ahead of the pace; the squares show each day of the month.",
      },
      add: {
        title: "Add a purchase",
        body: "Log something in seconds. Hold the button (or use the arrow) for income, a transfer or an import. On a phone it's in the middle of the bottom bar.",
      },
      money: {
        title: "Your money",
        body: "In Insights: every account and card with today's balance, totals per currency, income received and what currency exchange has cost you. Beside it, the charts for the month, the year and your net worth.",
      },
      import: {
        title: "Import statements",
        body: "Upload the CSV or OFX your bank exports: Nubank, Inter, Itaú, OFX from almost any bank, or a plain CSV. Repeated merchants are grouped, so you pick a category once for each place.",
      },
      review: {
        title: "To review",
        body: "Whatever the app couldn't classify on its own lands here. Picking a category for one item also files the others from the same place.",
      },
      budget: {
        title: "Budget",
        body: "How much you want to spend per category each month, and how each one is going.",
      },
      settings: {
        title: "Settings",
        body: "Your plan, accounts and cards (type each one's balance today here), categories, merchant rules, people who split costs with you, appearance and language.",
      },
      feedback: {
        title: "Feedback",
        body: "Something broke, something's confusing, or your bank isn't supported? Tap here and write. It goes straight to the person who builds the app, along with the page you were on, so it gets fixed as you use it.",
      },
      rules: {
        title: "What it does on its own",
      },
    },
    rules: {
      learn: "Learns: once you give a place a category, its next purchases come with it.",
      bank: "Uses your bank's own label to guess the category of a place it doesn't know yet.",
      cardPayment: "Recognises paying a card's bill and treats it as a transfer, not spending, so nothing counts twice.",
      duplicates: "Skips rows already imported, so importing the same statement twice is harmless.",
      fx: "Converts purchases in other currencies at that day's rate.",
      balance: "Balances: type what the bank shows today in Settings → Accounts and it works out the rest.",
      pot: "Pot: recurring bills and one-off setup purchases stay out of the daily pace.",
      monthly: "Monthly: fixed bills and recurring ones come off the top of the month; what's left is what you can spend.",
    },
  },
  "pt-BR": {
    label: "Tour",
    progress: "{n} de {total}",
    next: "Próximo",
    back: "Voltar",
    skip: "Pular o tour",
    finish: "Entendi",
    restart: "Ver o tour de novo",
    steps: {
      heroPot: {
        title: "Livre hoje",
        body: "Quanto dá para gastar hoje e ainda fazer o pote durar até a data final. Fica vermelho quando você passa do ritmo; os quadradinhos são os dias do mês.",
      },
      heroMonthly: {
        title: "Livre hoje",
        body: "O que sobra para gastar no mês, dividido pelos dias que faltam. Fica vermelho quando você passa do ritmo; os quadradinhos são os dias do mês.",
      },
      add: {
        title: "Lançar um gasto",
        body: "Registre uma compra em segundos. Segure o botão (ou use a setinha) para entrada, transferência ou importar extrato. No celular ele fica no meio da barra de baixo.",
      },
      money: {
        title: "Seu dinheiro",
        body: "Em Análises: cada conta e cartão com o saldo de hoje, o total por moeda, as entradas recebidas e quanto o câmbio já te custou. Ao lado, os gráficos do mês, do ano e do patrimônio.",
      },
      import: {
        title: "Importar extrato",
        body: "Suba o CSV ou OFX que o banco exporta: Nubank, Inter, Itaú, OFX de quase qualquer banco ou um CSV simples. Os estabelecimentos repetidos vêm agrupados, então você escolhe a categoria uma vez por lugar.",
      },
      review: {
        title: "Para revisar",
        body: "O que o sistema não conseguiu classificar sozinho cai aqui. Ao escolher a categoria de um item, os outros do mesmo lugar saem junto.",
      },
      budget: {
        title: "Orçamento",
        body: "Quanto você quer gastar por categoria em cada mês, e como cada uma está indo.",
      },
      settings: {
        title: "Ajustes",
        body: "Seu plano, contas e cartões (é aqui que você digita o saldo de hoje de cada um), categorias, regras de estabelecimento, pessoas que dividem gastos com você, aparência e idioma.",
      },
      feedback: {
        title: "Feedback",
        body: "Algo quebrou, ficou confuso, ou seu banco não é lido? Toque aqui e escreva. Chega direto pra quem faz o app, junto com a página em que você estava, e ele vai sendo ajustado conforme vocês usam.",
      },
      rules: {
        title: "O que ele faz sozinho",
      },
    },
    rules: {
      learn: "Aprende: depois que você dá uma categoria a um lugar, as próximas compras de lá já vêm com ela.",
      bank: "Usa a categoria que o próprio banco manda para adivinhar a de um lugar que ele ainda não conhece.",
      cardPayment: "Reconhece o pagamento da fatura e trata como transferência, não como gasto, para nada contar duas vezes.",
      duplicates: "Ignora linhas que já foram importadas: importar o mesmo extrato duas vezes não duplica nada.",
      fx: "Converte compras em outra moeda pela cotação do dia.",
      balance: "Saldos: digite o que o banco mostra hoje em Ajustes → Contas e ele acerta o resto.",
      pot: "Pote: contas recorrentes e compras únicas de instalação ficam fora do ritmo diário.",
      monthly: "Mensal: gastos fixos e contas recorrentes saem do topo do mês; o que sobra é o que dá para gastar.",
    },
  },
});
