# Conversa por regras

O chat executa consultas determinísticas no servidor. Não depende de um modelo de linguagem, chave de IA ou envio dos extratos para outro serviço. O motor puro está em `app/shared/chat.ts`; `worker/routes/chat.ts` autentica o usuário, resolve a banca e consulta os dados antes de gerar a resposta.

As intenções disponíveis são saldo, limite diário, orçamento restante, gastos por categoria, receitas recebidas, contas em aberto, projeção e plano de quitação. Exemplos:

- “Quanto posso gastar por dia?”
- “Quanto gastei em Mercado em setembro de 2026?”
- “Quais contas vão vencer?”
- “Qual cartão pagar primeiro?”
- “Quanto recebi este mês?”

Sem referência explícita, a consulta usa o mês selecionado na aplicação. Um mês por nome usa o ano selecionado; `2026-09` e “setembro de 2026” especificam o período. “Este mês”, “mês passado” e “próximo mês” usam a data atual em Manaus. Cada resposta identifica a banca e o período consultados. O saldo sempre é o registrado até hoje; selecionar um mês histórico não transforma o saldo atual em saldo histórico.

Os valores são os mesmos dos cálculos usados pelas telas. Receitas previstas não viram saldo recebido. Gastos por categoria consideram apenas despesas realizadas no mês, até hoje. O resumo de gastos informa os pagamentos de dívidas separadamente. Contas pagas não entram na lista de pendências, que inclui atrasadas e vence até o fim do mês consultado. Projeção e quitação descrevem hipóteses, sem prometer taxas, datas ou dinheiro disponível.

O motor não modifica lançamentos, paga contas ou envia transferências. Pedidos de alteração recebem orientação para a tela correspondente. Perguntas não reconhecidas mostram os assuntos disponíveis. A interpretação usa um vocabulário delimitado, sem compreensão irrestrita de linguagem ou contexto de mensagens anteriores. Não detecta assinaturas esquecidas, fraudes ou duplicatas por conversa.

Mensagens permanecem limitadas ao usuário autenticado e à banca autorizada (`user_id` e `subject`). O histórico armazena até as últimas 100 mensagens por consulta; “Nova conversa” apaga o histórico desse usuário nessa banca. Cada mensagem aceita até 2.000 caracteres, com limite de 30 consultas por hora por usuário. A origem das requisições é validada pelo servidor. O histórico pode conter consultas de meses diferentes; o período aparece em cada resposta.

Validação: `node --experimental-strip-types --test tests/chat.test.ts`, dentro de `app`, cobre períodos, dinheiro previsto versus recebido, centavos e limites de categoria, contas pagas/vencidas, seleção de intenção, hipóteses de quitação e uso exclusivo do snapshot autorizado.
