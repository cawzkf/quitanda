# Open Finance com Pluggy

A integração usa o consentimento do titular no Pluggy Connect. O Quitanda não recebe senha bancária nem simula uma autorização. Ter o código instalado não cria uma conta Pluggy, habilita bancos no contrato ou concede acesso a contas reais.

## Configuração

Na pasta `app`, configure `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` no servidor. Para desenvolvimento, use um arquivo `app/.dev.vars`, já ignorado pelo Git:

```dotenv
PLUGGY_CLIENT_ID="seu-client-id"
PLUGGY_CLIENT_SECRET="seu-client-secret"
PLUGGY_SANDBOX="true"
```

Os valores acima são marcadores. Obtenha as credenciais no painel Pluggy e preencha localmente; não as envie por chat, não use prefixo `VITE_` e não as coloque em `public/`, `wrangler.jsonc` ou no repositório. Sem configuração completa, a aplicação mantém a integração indisponível.

`PLUGGY_SANDBOX` é `true` por padrão. Use `false` apenas no ambiente preparado para conexões reais. `PLUGGY_WEBHOOK_SECRET` é opcional e deve ser um segredo aleatório exclusivo com pelo menos 32 caracteres, cadastrado no servidor e no header do webhook Pluggy; não reutilize uma credencial de cliente. Um modelo sem valores reais está em `app/.dev.vars.example`.

No modo Sandbox são permitidos os conectores fictícios, incluindo os fluxos básicos, e o conector MeuPluggy (id 200), que permite a quem desenvolve ler os próprios dados reais conectados em meu.pluggy.ai com credenciais de teste. No modo real são aceitos somente conectores de Open Finance regulado. Na instância de demonstração (`QUITANDA_DEMO=true`), o Sandbox é forçado e o MeuPluggy fica oculto e bloqueado, de modo que só os bancos fictícios aparecem. No piloto, `QUITANDA_MEUPLUGGY_USERS` recebe uma lista de e-mails separados por vírgula: o MeuPluggy só aparece para esses logins, e só depois de o e-mail ser confirmado; sem a variável, ele fica liberado (desenvolvimento local). O backend verifica o ambiente no catálogo de conectores da Pluggy; não presume que os metadados resumidos do item estejam completos e não aceita uma indicação de ambiente enviada pelo navegador.

No ambiente Cloudflare que será publicado, cadastre os dois Workers Secrets pelo painel ou pelos comandos interativos:

```powershell
cd app
npx wrangler secret put PLUGGY_CLIENT_ID
npx wrangler secret put PLUGGY_CLIENT_SECRET
```

`wrangler secret put` publica uma nova versão imediatamente. Para preparar uma versão sem publicá-la, use `npx wrangler versions secret put NOME_DO_SEGREDO` e o fluxo de publicação de versões. O desenvolvimento local e a configuração remota são independentes. Veja [Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

Aplique as migrações D1 antes de executar o código novo: `npm run db:local` no desenvolvimento e `npm run db:remote` no ambiente remoto configurado. A publicação segue [o procedimento Cloudflare](cloudflare.md).

## Comportamento no Quitanda

- Conexões e contas sincronizadas pertencem ao login que autorizou o banco. Entrar na Nossa banca não concede acesso às conexões de outro participante. A importação automática cria registros pessoais.
- A importação financeira cobre contas `BANK` e `CREDIT` em BRL, em janela de até 120 dias, limitada a 500 registros por sincronização. Na conta corrente entram só transações `POSTED`; pendentes ali costumam ser agendamentos. Moedas estrangeiras não são tratadas como dinheiro recebido ou gasto em reais. Histórico mais antigo continua disponível pela importação de extrato.
- Cada conta `CREDIT` vira um cartão do plano, atualizado a cada sincronização: limite, dia de vencimento (só na criação; a edição do usuário prevalece) e saldo devedor igual ao limite utilizado (`balance`), que inclui as parcelas futuras. A taxa mensal continua informada pelo usuário.
- As faturas do cartão saem de `creditCardMetadata`: a fatura aberta soma as compras do `billForecastDate` mais recente, lançadas e pendentes, menos os estornos; as faturas seguintes somam as parcelas restantes dessas compras. A tela de Cartões mostra o gráfico e os itens de cada fatura.
- No cartão, compras `PENDING` entram marcadas como pendentes, contam no orçamento e são substituídas a cada sincronização; quando o banco confirma, viram lançamento comum sem duplicar. Pagamentos de fatura recebidos no cartão são ignorados, porque a conta corrente já registra o pagamento como **Dívidas**.
- Parcelas a partir da 2ª são datadas no vencimento da fatura que as cobra e ficam fora do orçamento do mês, porque já fazem parte da dívida do cartão. A 1ª parcela fica na data da compra e conta como gasto. Parcelamento de fatura e "limite convertido em saldo" entram como **Dívidas**.
- A categoria vem do provedor quando o lançamento chega sem uma: corridas viram Transporte, restaurantes viram Restaurantes, e assim por diante. Transferências ficam sem categoria. Aplicações e resgates (categoria `Investments` ou RDB, CDB, caixinha) vão para **Investimentos**, que não conta como gasto nem como receita. Ao mudar a categoria de um lançamento do banco, a escolha vale para todos os lançamentos do mesmo estabelecimento, inclusive os próximos.
- Depois de gravar, a sincronização marca como paga a conta a pagar pessoal que tiver um débito de mesmo valor na conta corrente, até 15 dias antes ou depois do vencimento; o débito recebe a categoria da conta.
- A identidade do provedor e a identificação de conteúdo dos extratos evitam repetição na sincronização e permitem associar um lançamento já importado. Transações sem identidade bancária inequívoca e registros manuais equivalentes exigem revisão.
- O disponível do banco já reflete seus lançamentos. O saldo combina esse disponível com o saldo inicial manual separado e o líquido dos registros manuais não associados; o saldo inicial antigo e as transações bancárias não são somados novamente. Revise registros antigos que descrevam as mesmas operações.
- O agendamento a cada hora consulta uma conexão, alternando pelos itens consultados há mais tempo, sem forçar atualização bancária com `PATCH`. A ação de sincronizar e o agendamento dependem da disponibilidade do Pluggy e do consentimento vigente; o lote limitado não garante que todas as conexões sejam consultadas em cada hora.
- Desconectar revoga o item no provedor, interrompe atualizações e apaga os dados importados por padrão. Mantê-los exige escolha explícita; nesse caso, a conexão aparece como encerrada em Ajustes e os dados podem ser apagados depois.
- A data exibida como “Consultado em” indica quando o Quitanda leu o cache do provedor; não garante que o banco atualizou os dados naquele instante. Se a pessoa escolher manter os dados, o último saldo consultado é preservado e deixa de acompanhar o banco.

A sincronização grava até 500 lançamentos por uma única consulta com parâmetros JSON, mantendo todas as alterações em um lote atômico. Isso evita uma consulta por lançamento e respeita o limite de parâmetros e o orçamento de consultas do [Cloudflare D1](https://developers.cloudflare.com/d1/platform/limits/).

## Contrato do provedor

O host da API é fixo: `https://api.pluggy.ai`. O servidor troca as credenciais por uma API key e emite um Connect Token curto para o navegador. A API key fica no servidor. A associação com o usuário é enviada em `options.clientUserId`; enviá-la na raiz de `/connect_token` é ignorado pelo provedor. O servidor deve consultar o item e conferir esse identificador antes de associar a conexão à conta autenticada. Veja [autenticação Pluggy](https://docs.pluggy.ai/en/reference/authentication).

Transações usam `/v2/transactions`, com paginação por cursor. O `next` retornado é uma query string do mesmo endpoint, nunca um host de destino fornecido pelo usuário. O endpoint antigo `/transactions` será removido em 31/12/2026. Veja [paginação](https://docs.pluggy.ai/en/reference/basic-concepts) e [listagem atual](https://docs.pluggy.ai/en/reference/transaction/transactions-list-by-cursor).

O saldo disponível de uma conta `BANK` vem de `balance`. `closingBalance` pode incluir valores bloqueados; não deve substituir o disponível. Em cartão Open Finance, `balance` representa limite utilizado e não demonstra, sozinho, uma dívida vencida com juros. Veja [contas e saldos](https://docs.pluggy.ai/en/docs/products/accounts).

## Consentimento, ambientes e operação

O Pluggy usa o mesmo host para Sandbox e produção. Sandbox utiliza conectores sintéticos, não acesso bancário real; os dados podem mudar e itens inativos são removidos após 30 dias. A opção `includeSandbox` pertence ao widget. Veja [ambientes do Connect](https://docs.pluggy.ai/en/docs/connect-widget/environments) e [Sandbox](https://docs.pluggy.ai/en/docs/guides/sandbox).

Para bancos reais, habilite os conectores regulados no contrato e na configuração do painel Pluggy. O titular precisa concluir o consentimento no banco. Cobertura, produtos e frequência de atualização dependem da instituição e do contrato; autenticação adicional, consentimento expirado ou revogado e indisponibilidade podem interromper a sincronização. Veja [conectores Open Finance](https://docs.pluggy.ai/en/docs/open-finance/overview).

`UPDATED` pode ter execução `PARTIAL_SUCCESS`; isso não comprova que todos os produtos foram recuperados. `PENDING` inclui pagamentos agendados e não deve virar movimentação realizada; por isso, só as compras pendentes do cartão entram, sempre marcadas e substituídas na sincronização seguinte. Itens do MeuPluggy não aceitam `PATCH /items`: a atualização acontece em meu.pluggy.ai ou na rotina do provedor. O tipo `DEBIT`/`CREDIT` determina saída/entrada; cartões usam uma convenção de sinal diferente de contas bancárias. Veja [ciclo do item](https://docs.pluggy.ai/en/docs/connections/item-lifecycle) e [transações](https://docs.pluggy.ai/en/docs/products/transactions).

As leituras do Quitanda consultam os dados que o Pluggy já sincronizou. Pedir atualização ao banco e ler o último resultado são operações diferentes. Atualizações manuais também estão sujeitas a limites; não se deve implementar atualização periódica com uma sequência de `PATCH /items`. Veja [limites Pluggy](https://docs.pluggy.ai/en/reference/rate-limits).

Excluir o item no Pluggy revoga o consentimento Open Finance e remove os dados associados no provedor. Isso é uma operação externa distinta da política de retenção de lançamentos já importados no Quitanda. Veja [exclusão](https://docs.pluggy.ai/en/reference/items/items-delete) e [retenção](https://docs.pluggy.ai/en/docs/connections/item-lifecycle).

O webhook opcional recebe `POST /api/banking/webhook` e exige o header `Authorization: Bearer <PLUGGY_WEBHOOK_SECRET>`. Cadastre esse header na criação do recurso `/webhooks` do Pluggy, pela API; o painel não permite configurar headers secretos. Use a URL HTTPS da implantação e nunca coloque o segredo na URL. O receptor relê somente itens previamente associados no banco do Quitanda e não usa dados financeiros, usuário ou URLs enviados no evento como fonte de verdade. Sem o segredo configurado, o endpoint permanece indisponível; a sincronização manual e o agendamento continuam disponíveis. Esse mecanismo usa os [headers personalizados documentados pelo Pluggy](https://docs.pluggy.ai/en/reference/webhooks), sem presumir uma assinatura HMAC.

Os testes automatizados usam respostas controladas do provedor e contas locais. Eles não comprovam uma conexão bancária real. A validação com Sandbox e, depois, com um banco real exige as credenciais do ambiente e uma autorização concluída pelo titular; nenhuma credencial deve ser enviada por chat.
