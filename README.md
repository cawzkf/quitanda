# Quitanda

Aplicação de organização financeira pessoal e compartilhada, preparada para Cloudflare Workers + D1. O piloto começa com você e seu namorado, com logins separados e um espaço compartilhado no aplicativo. Não exige conta bancária conjunta.

## Abrir no navegador

Na raiz deste repositório:

```powershell
cd app
npm ci
npm run dev
```

- **Interface:** http://127.0.0.1:5173/
- **API:** http://127.0.0.1:8787/api
- **Verificar API pela interface:** http://127.0.0.1:5173/api/health

`npm run dev` aplica as migrações locais e inicia Vite + a API no ambiente emulado do Cloudflare. Não precisa de login no Cloudflare para desenvolvimento. O banco local fica em `app/.wrangler/state/`, fora do Git. As duas portas devem estar disponíveis.

Use Node.js 24 compatível com Vite e PDF.js. O ambiente validado usa Node 24.11.0. O lockfile registra as dependências usadas.

## Primeiro uso do casal

1. Clique em **Criar conta**, informe seu nome, e-mail e uma senha com pelo menos 12 caracteres.
2. Na **Minha banca**, configure saldo inicial, receita prevista e orçamento.
3. Cadastre receitas recebidas, gastos e contas a pagar.
4. Em **Ajustes → Nossa banca**, crie o espaço e gere um convite.
5. A outra pessoa cria seu próprio login e abre o link do convite, ou cola o código em **Convidar**.
6. Escolham **Minha banca** para registros privados e **Nossa banca** para registros compartilhados.

O saldo e os lançamentos pessoais não são somados automaticamente ao espaço compartilhado. Um registro pertence a uma das duas perspectivas. Somente o autor pode alterar ou excluir seus lançamentos, contas e cartões; os membros podem consultar os registros compartilhados e ajustar o orçamento compartilhado.

## Funcionalidades implementadas

- Cadastro, login, logout, alteração de nome e senha; sessões persistidas no servidor.
- Visão geral com saldo, limite diário estimado, contas abertas e andamento da quitação.
- Gastos agrupados por dia, com busca por descrição/valor, filtros por mês/categoria/cartão/autor, edição, exclusão e exportação CSV. Receitas ficam disponíveis em Mais opções.
- Limites por categoria, mês e banca, com alertas e edição. Lançamentos do banco conectado chegam com a categoria informada pelo banco; as sugestões por descrição dependem de aceitação explícita.
- Contas a pagar com edição, exclusão, histórico e confirmação de pagamento.
- Cartões com identificação parcial, limite, saldo devedor, taxa mensal, edição e registro de pagamentos.
- Simulação de quitação por maiores taxas ou menores dívidas, com gráfico e tabela mensal.
- Projeção de saldo por três ou seis meses, baseada nas premissas informadas.
- Convites de uso único, válidos por sete dias, para compartilhar a banca.
- Importação com prévia, seleção de linhas e revisão de tipos/categorias.
- Open Finance com Pluggy Connect: consentimento do titular, conexões pessoais, saldos e sincronização de lançamentos de contas bancárias; ativação depende das credenciais e do contrato Pluggy.
- Tema claro/escuro/sistema, busca de telas e navegação adaptada ao celular.
- Assistente de consultas com histórico privado por login. Responde com regras determinísticas, sem IA generativa.
- Exportação JSON dos dados da banca selecionada.

A aplicação registra operações já realizadas; não transfere dinheiro, paga boletos ou contrata parcelamentos.

## Importação de extratos

**PDF:** suporta o layout de extrato de conta do Nubank com texto selecionável. Não é um leitor universal de faturas nem faz OCR. Limites: 5 MB, 30 páginas e 500 lançamentos. Confere os lançamentos com os totais diários e do período; se não conseguir reconciliar, recusa a importação completa.

**CSV:** use o modelo disponível na própria tela. Colunas obrigatórias: `data;descricao;valor`. Colunas opcionais: `categoria;tipo`. Aceita data ISO ou `DD/MM/AAAA`, valor em reais e categorias da aplicação. Sem coluna tipo, negativo é gasto e positivo é receita.

O arquivo original é processado no navegador. Somente as linhas confirmadas são enviadas à API; o PDF não é copiado para o repositório nem armazenado no servidor. Uma nova exportação do extrato mensal acrescenta somente os lançamentos novos, mesmo com bytes e ordem diferentes. A prévia identifica os já importados e preserva categorias ajustadas. Na Nossa banca, a proteção também vale quando os dois integrantes importam o mesmo extrato.

A identificação considera data, tipo original, valor, descrição normalizada e o número da ocorrência entre linhas iguais. Assim, duas compras iguais presentes no arquivo continuam sendo duas compras. Sem identificador bancário único, transações indistinguíveis de contas diferentes e mudanças feitas pelo banco no conteúdo exigem revisão; não é uma conciliação bancária universal. Duplicações criadas antes desta correção não são excluídas automaticamente.

Pagamentos de fatura importados entram como despesas de **Dívidas**. Eles não atualizam automaticamente o saldo devedor de um cartão. Depois de importar um pagamento, use **Editar cartão** para informar o saldo devedor atualizado; não registre a mesma despesa de novo em **Registrar pagamento**.

## Regras dos números

- Valores persistidos e cálculos usam centavos inteiros; taxas mensais usam centésimos de ponto percentual.
- Saldo = saldo inicial + receitas recebidas − despesas registradas até hoje.
- Com contas bancárias conectadas, o saldo usa o disponível informado pelo banco, mais o saldo inicial manual separado e os lançamentos manuais não associados ao banco. O saldo inicial antigo e os lançamentos bancários não são somados novamente ao saldo atual recebido.
- Receita mensal prevista serve para projeções; não antecipa receitas no saldo disponível. O saldo inicial precisa corresponder ao início dos registros importados.
- Orçamento de gastos exclui despesas da categoria Dívidas, que têm reserva separada.
- Reserva de dívidas desconta pagamentos de Dívidas já registrados no mês.
- Limite diário respeita o saldo após reservas, o orçamento restante e os dias restantes do mês.
- Pagar uma conta gera um gasto e remove sua reserva na mesma transação.
- Pagamento de cartão reduz a dívida e gera um gasto; repetir a mesma solicitação não registra outro pagamento.
- Editar o saldo devedor de um cartão ajusta a simulação e não gera um novo gasto.
- Quitação simula taxas fixas e pagamento mensal a partir do próximo mês, por até 360 meses, sem novas compras, tarifas, multas ou mínimos obrigatórios. As condições reais do banco podem ser diferentes.
- Projeção repete a receita prevista, orçamento e reserva de dívidas, a partir do saldo atual. Não é uma previsão de integração bancária.

## Verificação

```powershell
cd app
npm run build
npm run lint
npm test
npm run test:e2e
npm run format:check
```

Os testes de navegador usam Edge instalado e iniciam os servidores se necessário. Os testes criam contas próprias no banco local, sem contas padrão para produção. O teste de PDF real é opcional: configure a variável local `QUITANDA_PDF_FIXTURE` com um caminho de PDF. Ele verifica somente a prévia, sem confirmar a importação.

## Design e limites atuais

[Figma — Quitanda Telas](https://www.figma.com/design/KcFTKfAlr8zpQMIDFUj8Fq/Quitanda-Telas?node-id=0-1)

A visão geral e os assets foram consultados no Figma. Depois que a integração atingiu o limite Starter, o PDF exportado do protótipo foi usado para revisar Gastos, Cartões, Plano, Projeção, Conversar, Ajustes, entrada e convites. A revisão cobre computador, celular e tablet; as capturas locais de conferência ficam em `app/.design-review/`, fora do Git. Veja [cobertura do protótipo](docs/design.md) para referências e diferenças funcionais.

A integração bancária requer `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` no servidor. Sem essas credenciais, a interface informa a configuração pendente e mantém a importação manual disponível. `PLUGGY_SANDBOX` usa testes sintéticos por padrão; bancos reais exigem habilitação no contrato e consentimento do titular. Consulte [configuração, segurança e limites de Open Finance](docs/open-finance.md).

A sincronização importa contas `BANK`, em BRL, com transações realizadas (`POSTED`), numa janela de até 120 dias e com limite de 500 registros por sincronização. Cartões conectados são metadados informativos; não criam cartões ou dívidas automaticamente no plano. Saldos devedores e taxas dos cartões do plano continuam sendo informados manualmente.

IA generativa, envio/verificação de e-mail e recuperação de senha por e-mail ainda não estão implementados. O endpoint de estado carrega só os lançamentos do mês selecionado; o saldo é somado no banco sobre todo o histórico, e a busca global e a prévia de importação consultam endpoints próprios.

Veja [arquitetura e decisões](docs/architecture.md), [como publicar no Cloudflare](docs/cloudflare.md) e [como publicar num servidor próprio com Docker](docs/deploy-vps.md).
