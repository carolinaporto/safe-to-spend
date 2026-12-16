# Auditoria de navegação (proposta, para aprovar)

Público: a irmã e a amiga da dona. Brasileiras, modo **Mensal** ou **Pote**, sem interesse em finanças. Elas abrem o app para três coisas: **lançar um gasto**, **ver se está tudo bem** e, de vez em quando, **arrumar** (categorizar, ajustar o plano).

Tarefas usadas na tabela:
**L** lançar gasto · **OK** ver se estou bem no mês · **F** corrigir/categorizar · **P** montar o plano · **S** acertar com pessoas · **M** mover dinheiro entre contas/moedas · **A** admin

## Aba por aba

| Aba hoje | Para que serve (no código) | Tarefas | Frequência (usuária comum) | Sobreposição | Veredito |
|---|---|---|---|---|---|
| **Início** | Placar "Livre hoje", quadrados do mês, ritmo × plano, cartões do modo (Mensal: dinheiro do mês + poupança; Pote: pote + adicionar ao pote), patrimônio, orçamento resumido, gasto do mês por categoria, gastos por mês, contas, Atenção | OK, L (formulário no desktop) | Diária | Orçamento (resumo), Renda (entradas do pote), Transferências (contas) | **Manter**. Ganha o resumo de Renda |
| **Lançamentos** | Lista filtrável, edição, categorização em lote, regra de estabelecimento, exportar CSV, marcar no pote | F, L | Semanal | Importar (fila de revisão), Transferências (aparecem como linhas "transferência") | **Manter e ampliar**: vira a casa de todo movimento de dinheiro |
| **Importar** | Enviar extrato CSV, histórico de importações, fila "precisa revisar" | F | Mensal ou nunca (a maioria lança à mão) | A fila de revisão é uma visão de Lançamentos | **Virar ação dentro de Lançamentos**: botão "Importar extrato" (abre painel) + filtro/aba "Para revisar" |
| **Transferências** | Registrar transferência/câmbio, histórico, custo de câmbio acumulado, gráficos de custo | M | Raro (só quem tem duas moedas) | É um tipo de lançamento; os custos de câmbio aparecem também em Renda | **Juntar em Lançamentos**: tipo "Transferência" no seletor, aba "Transferências" na lista, "+ Transferência" no menu do botão Novo; o custo de câmbio vira um bloco em Dinheiro |
| **Orçamento** | Limite por categoria no mês, levar sobra, copiar mês anterior | P, OK | Mensal (início do mês) | Início mostra o resumo; Ajustes → Plano define o teto | **Manter** (Mensal e Pote). Passa a mostrar o plano do mês no topo (equação) e tem link "Editar plano" |
| **Pessoas** | Quem deve a quem, marcar como acertado, cadastro de pessoas | S | Semanal para quem divide casa, nunca para quem mora só | Divisão nasce no lançamento; cadastro de pessoas é configuração | **Mover**: saldos viram aba "Pessoas" dentro de Lançamentos (filtro por pessoa + cartão "quem deve"); cadastro vai para Ajustes → Pessoas. Atenção no Início continua avisando |
| **Renda** | Entradas, quanto está em cada moeda, conversões, custo de câmbio, marcar no pote | OK (pote), M | Raro | Entradas = lançamentos do tipo entrada; moedas/câmbio = Transferências | **Dividir**: entradas viram filtro "Entradas" em Lançamentos (com a marca "no pote"); o quadro "por moeda + custo de câmbio" vai para um bloco **Dinheiro** no Início (desktop largo) e em Lançamentos → Transferências |
| **Ajustes** | Aparência, Plano, Contas, Recorrentes, Categorias, Regras de estabelecimento | P | Rara (montagem e ajustes) | Conta tem aparência também | **Manter como único lugar de configuração**, com navegação por seções |
| **Conta** | Perfil, aparência, trocar senha, sair de todos os aparelhos | — | Rara | Aparência duplicada com Ajustes | **Juntar em Ajustes** (seções "Meu acesso") |
| **Admin** | Usuárias, convites, links de redefinição | A | Só a dona | — | **Juntar em Ajustes** como seção "Admin", visível só para admin |

### Ideias avaliadas

- **Transferências dentro de Lançamentos.** Sim. Transferência já é um lançamento com duas pernas e já aparece na lista. Uma aba própria só faz sentido para quem tem duas moedas, e o custo de câmbio cabe num bloco.
- **Importar como ação de Lançamentos.** Sim. Ninguém pensa em "ir para Importar"; a pessoa está olhando a lista e quer trazer o extrato. A fila de revisão é a mesma lista com um filtro.
- **Renda em Início ou Orçamento.** Em parte. As entradas são lançamentos (filtro). O que Renda tem de único, o saldo por moeda e o custo de câmbio, é informação de "como está meu dinheiro" e vai para o Início como bloco **Dinheiro** (no Pote) ou para Lançamentos → Transferências. Orçamento não é o lugar: lá é limite de gasto.
- **Conta + Ajustes + Admin.** Sim. Hoje são três lugares de configuração e a aparência aparece em dois.
- **Pessoas.** Os saldos têm uso real para quem divide casa, mas não justificam um lugar fixo na barra do celular. Ficam como aba de Lançamentos ("Pessoas"); o Início segue avisando "Marina te deve" na Atenção, com link direto.

## Navegação proposta

**Celular** (barra de baixo, 4 itens + botão):
`Início · Lançamentos · [+ Gasto] · Orçamento · Ajustes`

- "Mais" some. Tudo que estava lá agora é aba de Lançamentos ou seção de Ajustes.
- Tocar e segurar **+ Gasto** (ou a setinha ao lado no sheet) dá Entrada / Transferência / Importar extrato.

**Desktop** (barra do topo): `Início · Lançamentos · Orçamento · Ajustes` + botão **+ Gasto** (com menu: Entrada, Transferência, Importar extrato) + menu da conta (tema, idioma, sair).

### O que cada aba contém depois

- **Início**: placar, quadrados, ritmo; cartões do modo; Atenção (inclui pessoas e faturas); bloco Dinheiro (contas, por moeda, custo de câmbio); gastos por categoria e por mês.
- **Lançamentos**: abas de filtro `Todos · Gastos · Entradas · Transferências · Para revisar · Pessoas`; filtros, busca, lote, exportar; botões Importar extrato e Nova transferência; painel de detalhe para editar.
- **Orçamento**: equação do mês (Mensal) ou pote (Pote) no topo; limites por categoria; copiar mês anterior; link para editar o plano.
- **Ajustes**: seções `Aparência · Plano · Contas · Recorrentes · Categorias · Regras · Pessoas · Meu acesso · Admin*`.

## Onde cada recurso termina (nada se perde)

| Recurso atual | Onde fica |
|---|---|
| Placar, quadrados, ritmo, projeção | Início |
| Cartões Mensal (dinheiro do mês, poupança) e Pote (adicionar ao pote) | Início |
| Formulário de lançamento | + Gasto (sheet no celular, painel no desktop) e coluna do Início no desktop |
| Lista, filtros, busca, editar, apagar, categorizar em lote, regra sugerida, exportar CSV | Lançamentos |
| Marcar entrada "no pote" | Lançamentos → Entradas (e no detalhe) |
| Enviar CSV, histórico de importações | Lançamentos → Importar extrato (painel) |
| Fila "precisa revisar" | Lançamentos → Para revisar (contador na aba e na Atenção do Início) |
| Registrar / editar / apagar transferência | Lançamentos → Transferências e + Gasto → Transferência |
| Custo de câmbio acumulado, por serviço, gráficos | Lançamentos → Transferências (topo) e Início → bloco Dinheiro |
| Renda: total recebido, por moeda, conversões | Início → bloco Dinheiro; Lançamentos → Entradas (total no rodapé) |
| Quem deve a quem, marcar como acertado | Lançamentos → Pessoas; atalho na Atenção do Início |
| Cadastro de pessoas | Ajustes → Pessoas |
| Limites por categoria, levar sobra, copiar mês | Orçamento |
| Plano (moeda base, modo, números) | Ajustes → Plano (link a partir de Orçamento) |
| Contas, Recorrentes, Categorias, Regras | Ajustes |
| Aparência (tema, idioma) | Ajustes → Aparência (e o menu da conta, atalho) |
| Perfil, trocar senha, sair de todos os aparelhos | Ajustes → Meu acesso |
| Usuárias, convites, links de redefinição | Ajustes → Admin (só admin) |

URLs antigas (`/import`, `/transfers`, `/people`, `/income`, `/account`, `/admin`) redirecionam para o novo lugar, então links salvos continuam funcionando.

## Telas largas, em uma frase

Largura extra vira **mais colunas e painéis lado a lado**, não números maiores. O placar fica do mesmo tamanho e continua sendo o maior elemento. Texto corrido fica em até ~70 caracteres, barras e tabelas têm largura máxima por cartão, e a partir de 1920 px aparece uma terceira coluna fixa (Atenção / detalhe / resumo). Breakpoints: celular < 768, tablet/laptop 1024–1280, largo ≥ 1440, muito largo ≥ 1920.
