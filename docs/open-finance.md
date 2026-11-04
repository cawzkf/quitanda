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

No modo Sandbox são permitidos os conectores fictícios, incluindo os fluxos básicos. No modo real são aceitos somente conectores de Open Finance regulado. O backend verifica o ambiente no catálogo de conectores da Pluggy; não presume que os metadados resumidos do item estejam completos e não aceita uma indicação de ambiente enviada pelo navegador.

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
- A importação financeira cobre contas `BANK` em BRL e transações `POSTED`, em janela de até 120 dias, limitada a 500 registros por sincronização. Movimentos pendentes e moedas estrangeiras não são tratados como dinheiro recebido ou gasto em reais. Histórico mais antigo continua disponível pela importação de extrato.
- Contas `CREDIT` fornecem metadados; a integração não cria dívida de cartão ou taxa de juros no plano. Os cartões do plano continuam exigindo saldo devedor e taxa informados pelo usuário.
- A identidade do provedor e a identificação de conteúdo dos extratos evitam repetição na sincronização e permitem associar um lançamento já importado. Transações sem identidade bancária inequívoca e registros manuais equivalentes exigem revisão.
- O disponível do banco já reflete seus lançamentos. O saldo combina esse disponível com o saldo inicial manual separado e o líquido dos registros manuais não associados; o saldo inicial antigo e as transações bancárias não são somados novamente. Revise registros antigos que descrevam as mesmas operações.
- O agendamento a cada hora consulta uma conexão, alternando pelos itens consultados há mais tempo, sem forçar atualização bancária com `PATCH`. A ação de sincronizar e o agendamento dependem da disponibilidade do Pluggy e do consentimento vigente; o lote limitado não garante que todas as conexões sejam consultadas em cada hora.
- Desconectar revoga o item no provedor e interrompe atualizações. Os registros já importados permanecem no histórico do Quitanda.
- A data exibida como “Consultado em” indica quando o Quitanda leu o cache do provedor; não garante que o banco atualizou os dados naquele instante. Após desconectar, o último saldo consultado é preservado e deixa de acompanhar o banco.

A sincronização grava até 500 lançamentos por uma única consulta com parâmetros JSON, mantendo todas as alterações em um lote atômico. Isso evita uma consulta por lançamento e respeita o limite de parâmetros e o orçamento de consultas do [Cloudflare D1](https://developers.cloudflare.com/d1/platform/limits/).

## Contrato do provedor

O host da API é fixo: `https://api.pluggy.ai`. O servidor troca as credenciais por uma API key e emite um Connect Token curto para o navegador. A API key fica no servidor. A associação com o usuário é enviada em `options.clientUserId`; enviá-la na raiz de `/connect_token` é ignorado pelo provedor. O servidor deve consultar o item e conferir esse identificador antes de associar a conexão à conta autenticada. Veja [autenticação Pluggy](https://docs.pluggy.ai/en/reference/authentication).

Transações usam `/v2/transactions`, com paginação por cursor. O `next` retornado é uma query string do mesmo endpoint, nunca um host de destino fornecido pelo usuário. O endpoint antigo `/transactions` será removido em 31/12/2026. Veja [paginação](https://docs.pluggy.ai/en/reference/basic-concepts) e [listagem atual](https://docs.pluggy.ai/en/reference/transaction/transactions-list-by-cursor).

O saldo disponível de uma conta `BANK` vem de `balance`. `closingBalance` pode incluir valores bloqueados; não deve substituir o disponível. Em cartão Open Finance, `balance` representa limite utilizado e não demonstra, sozinho, uma dívida vencida com juros. Veja [contas e saldos](https://docs.pluggy.ai/en/docs/products/accounts).

## Consentimento, ambientes e operação

O Pluggy usa o mesmo host para Sandbox e produção. Sandbox utiliza conectores sintéticos, não acesso bancário real; os dados podem mudar e itens inativos são removidos após 30 dias. A opção `includeSandbox` pertence ao widget. Veja [ambientes do Connect](https://docs.pluggy.ai/en/docs/connect-widget/environments) e [Sandbox](https://docs.pluggy.ai/en/docs/guides/sandbox).

Para bancos reais, habilite os conectores regulados no contrato e na configuração do painel Pluggy. O titular precisa concluir o consentimento no banco. Cobertura, produtos e frequência de atualização dependem da instituição e do contrato; autenticação adicional, consentimento expirado ou revogado e indisponibilidade podem interromper a sincronização. Veja [conectores Open Finance](https://docs.pluggy.ai/en/docs/open-finance/overview).

`UPDATED` pode ter execução `PARTIAL_SUCCESS`; isso não comprova que todos os produtos foram recuperados. `PENDING` inclui pagamentos agendados e não deve virar movimentação realizada. O tipo `DEBIT`/`CREDIT` determina saída/entrada; cartões usam uma convenção de sinal diferente de contas bancárias. Veja [ciclo do item](https://docs.pluggy.ai/en/docs/connections/item-lifecycle) e [transações](https://docs.pluggy.ai/en/docs/products/transactions).

As leituras do Quitanda consultam os dados que o Pluggy já sincronizou. Pedir atualização ao banco e ler o último resultado são operações diferentes. Atualizações manuais também estão sujeitas a limites; não se deve implementar atualização periódica com uma sequência de `PATCH /items`. Veja [limites Pluggy](https://docs.pluggy.ai/en/reference/rate-limits).

Excluir o item no Pluggy revoga o consentimento Open Finance e remove os dados associados no provedor. Isso é uma operação externa distinta da política de retenção de lançamentos já importados no Quitanda. Veja [exclusão](https://docs.pluggy.ai/en/reference/items/items-delete) e [retenção](https://docs.pluggy.ai/en/docs/connections/item-lifecycle).

O webhook opcional recebe `POST /api/banking/webhook` e exige o header `Authorization: Bearer <PLUGGY_WEBHOOK_SECRET>`. Cadastre esse header na criação do recurso `/webhooks` do Pluggy, pela API; o painel não permite configurar headers secretos. Use a URL HTTPS da implantação e nunca coloque o segredo na URL. O receptor relê somente itens previamente associados no banco do Quitanda e não usa dados financeiros, usuário ou URLs enviados no evento como fonte de verdade. Sem o segredo configurado, o endpoint permanece indisponível; a sincronização manual e o agendamento continuam disponíveis. Esse mecanismo usa os [headers personalizados documentados pelo Pluggy](https://docs.pluggy.ai/en/reference/webhooks), sem presumir uma assinatura HMAC.

Os testes automatizados usam respostas controladas do provedor e contas locais. Eles não comprovam uma conexão bancária real. A validação com Sandbox e, depois, com um banco real exige as credenciais do ambiente e uma autorização concluída pelo titular; nenhuma credencial deve ser enviada por chat.
