# Quitanda

Organização financeira pessoal e do casal via Open Finance.

- **Disciplina:** Tecnologia Bancária (ECP6NA), prof. Jefferson Fernando dos Santos Ferreira
- **Entrega:** MVP final, AP1 do 2º bimestre
- **Aplicação (piloto):** https://minhaquitanda.com.br (contas reais; Sandbox da Pluggy e MeuPluggy para e-mails autorizados)
- **Demonstração:** https://demo.minhaquitanda.com.br (só instituições fictícias, sem dado real)
- **Vídeo de demonstração:** [quitanda-tour.mp4](https://github.com/cawzkf/quitanda/releases/download/ap1/quitanda-tour.mp4) (tour pela aplicação com dados fictícios)
- **Documento de Arquitetura de Software (DAS) v1.14:** [PDF](docs/das/Quitanda%20-%20Documento%20de%20Arquitetura%20de%20Software%20v1.14.pdf) e fonte em [docs/das/main.tex](docs/das/main.tex)

## 1. Informações do projeto

### Problema atacado

O sistema financeiro tradicional deixa a informação espalhada: cada banco mostra só os próprios dados, e o cliente soma saldo, fatura, parcelas e contas a pagar à mão. No cartão, a mesma compra aparece como compra, como parcela nas faturas seguintes e como pagamento de fatura na conta corrente; quem soma tudo conta o mesmo dinheiro duas ou três vezes. Para um casal, o problema cresce: parte dos gastos é comum, parte é de cada um, e conta conjunta não é necessária nem desejável para todos.

O Quitanda reúne os dados bancários autorizados pelo titular via Open Finance e os registros manuais, calcula saldo e limite diário sem dupla contagem e apoia decisões de pagamento e de compra, sem ver a senha bancária, sem movimentar dinheiro e sem misturar os dados de duas pessoas.

### Conceitos aplicados

| Conceito | Como aparece no Quitanda |
| --- | --- |
| **Open Finance** | Pilar desenvolvido, em modo de leitura: contas, saldos, transações, faturas e parcelas do cartão, via agregador Pluggy. |
| **Consentimento do titular** | Autorização no app do banco, confirmação explícita na Quitanda, painel com validade e escopo, revogação e expiração com descarte. |
| **LGPD** | Minimização, segregação por titular, direitos do art. 18 (acesso, portabilidade, eliminação) e trilha de auditoria imutável. |
| **APIs RESTful** | API própria em JSON consumida pelo frontend; cliente da API REST da Pluggy no servidor. |
| **Sandbox Regulatório** | Sandbox do agregador para desenvolver e demonstrar; o Sandbox do Banco Central é o caminho para operar como participante. |
| **DREX, tokenização e DLT** | Fora do escopo do MVP, com justificativa e ponto de extensão na seção 5. |

### Funcionalidades

- Cadastro e login por senha ou por biometria do aparelho (passkeys/WebAuthn); confirmação de e-mail e recuperação de senha por link de uso único.
- **Minha banca** (registros privados) e **Nossa banca** (compartilhada por convite de uso único, válido por sete dias).
- Conexão bancária por Open Finance com confirmação explícita, painel de consentimentos, histórico de acessos e desconexão com opção de apagar os dados importados.
- Sincronização de conta corrente e cartão: fatura aberta, faturas futuras pelas parcelas restantes e compras pendentes.
- Visão geral com saldo, limite diário estimado, reservas de contas e de dívidas.
- Contas a pagar preenchidas pela linha digitável ou pelo PDF do boleto (lidos no navegador), com baixa automática quando o débito aparece no banco.
- Plano de quitação com duas formas de pagar (seguir as faturas ou antecipar com a reserva), ordem por maiores taxas ou menores dívidas, projeção de saldo de 12 meses e Desejos ("Cabe", "Cabe, mas aperta", "Não cabe ainda"), com os juros embutidos no parcelado "sem juros" frente ao preço à vista.
- **Conversar:** perguntas sobre saldo, limite diário, gastos, contas, projeção e quitação respondidas por regras, com os mesmos cálculos das telas, e ajuda de uso com busca BM25 tolerante a erro de digitação que aprende as palavras de cada pessoa. Sem modelo de linguagem e sem enviar dados a outro serviço ([detalhes](docs/chat.md)).
- Importação de extratos OFX (qualquer banco), PDF do Nubank e CSV, com prévia e sem duplicar lançamentos.
- Exclusão da conta e exportação em JSON pela própria interface.

A aplicação registra operações já realizadas; não transfere dinheiro, não paga boletos e não contrata parcelamentos.

## 2. Equipe e papéis

Projeto individual. Todos os papéis foram exercidos por **Camila Félix dos Reis**:

| Papel | Responsabilidade no projeto |
| --- | --- |
| Analista de Ecossistema | Escolha do agregador, mapeamento das instituições alcançáveis, modelo de negócio e posicionamento frente a concorrentes. |
| Guardiã de Dados | Mapa LGPD, ciclo de vida do consentimento, trilha de auditoria, exclusão de conta, política de privacidade e termos de uso. |
| Arquiteta (lógica de negócio e DLT) | Domínio financeiro compartilhado, regras sem dupla contagem e avaliação de DLT/contratos inteligentes (seção 5). |
| Integradora | API REST, cliente Pluggy, sincronização, webhook, frontend web e implantação em servidor próprio. |

## 3. Planejamento e execução

O trabalho seguiu as quatro fases do guia inicial. O desenvolvimento foi incremental, com commits em conventional commits ao longo de cada entrega.

| Fase | Pesquisa | Entrega de código |
| --- | --- | --- |
| **1. Ecossistema** | Participação direta no Open Finance exige autorização regulatória; escolha da Pluggy como agregador (widget, catálogo, API única e Sandbox). | Cliente Pluggy, token curto de conexão, validação de ambiente do conector. |
| **2. Segurança** | Mapa LGPD, modelo de ameaças, comparação entre sessão opaca e JWT, OAuth2/PKCE no perímetro do agregador. | Sessão revogável, passkeys, checagem de origem, limites de tentativa, isolamento por dono e banca, trilha imutável. |
| **3. Blockchain** | Avaliação de DREX, tokenização e DLT frente ao problema do MVP. | Decisão registrada de não usar DLT no MVP e ponto de extensão definido (seção 5). |
| **4. Integração** | Contrato da API do provedor: paginação por cursor, conexão, validade e escopo do consentimento. | Sincronização tudo ou nada, expiração, revogação, webhook, agendamento e frontend. |

## 4. Arquitetura e decisões de projeto

### Camadas

```mermaid
flowchart TB
  A["Apresentação<br/>app web (React) • leitores de CSV, OFX, PDF e boleto no navegador"]
  B["Aplicação<br/>API REST • sessão, origem e banca • sincronização, consentimento, auditoria"]
  C["Domínio<br/>regras financeiras: saldo, limite diário, parcelas, quitação, boleto"]
  D["Infraestrutura<br/>SQLite • cliente Pluggy • agendamento, webhook, backup"]
  A --> B --> C
  D -. implementa interfaces .-> B
```

O domínio não conhece HTTP, interface nem banco. As mesmas regras rodam na API e nas telas, e a mesma API roda no servidor próprio (Node + SQLite em contêiner) ou na Cloudflare (Workers + D1), por um adaptador de banco.

### Principais decisões

| Decisão | Alternativa descartada | Motivo |
| --- | --- | --- |
| Pluggy como agregador | Integrar banco a banco | Participar diretamente do Open Finance exige autorização do Banco Central. |
| Sessão opaca e revogável (12 h sem uso, teto de 7 dias) | JWT de curta duração | Token aleatório com hash no banco é encerrado na hora (saída, troca de senha, exclusão); um JWT vale até expirar. |
| Confirmação na Quitanda além do banco | Confiar só na autorização do banco | A pessoa vê o que será lido, por quanto tempo e para quê, e pode recusar antes de qualquer importação. |
| Trilha de auditoria protegida no banco de dados | Proteção só no código | O banco recusa alteração e exclusão; um erro na aplicação não reescreve o histórico. |
| Sincronização tudo ou nada | Gravar conta a conta | Falha no meio não deixa dados pela metade. |
| Duas formas de pagar, com faturas como padrão | Só dividir a dívida pela reserva | O total já inclui as parcelas futuras, mas o dinheiro sai conforme o calendário das faturas; antecipar é uma decisão da pessoa. |
| Arquivos lidos no navegador | Upload ao servidor | Menos dado sensível no servidor e nenhum arquivo armazenado. |
| Servidor próprio com contêiner | Só plataforma gerenciada | Dados e operação sob controle próprio; Cloudflare mantida como alternativa. |

A lista completa, com diagramas UML de componentes, implantação, sequência, estados e entidades, está no DAS.

## 5. Lógica de negócio e contratos inteligentes

### Lógica de negócio

As regras ficam no módulo de domínio compartilhado (`app/shared`), testadas sem HTTP nem banco:

- Valores em centavos inteiros; taxas em centésimos de ponto percentual.
- A parcela 1 entra no orçamento do mês; da 2 em diante já é dívida do cartão. Pagamento de fatura vai para Dívidas na conta e é ignorado no cartão.
- Aplicar em CDB, RDB ou caixinha não é gasto, e resgatar não é receita.
- Limite diário respeita o saldo após reservas, o orçamento restante e os dias restantes do mês.
- Conta a pagar é baixada quando um débito de mesmo valor aparece até 15 dias do vencimento.
- **Seguir as faturas** paga em cada mês o que já está comprometido; a sobra da reserva vai só para dívida fora das faturas. **Antecipar com a reserva** usa o valor mensal inteiro para reduzir o saldo. Plano, projeção, Desejos e limite diário usam o modo escolhido.
- Desejo com folga abaixo de R$ 200,00 no mês mais apertado da projeção recebe "Cabe, mas aperta".

### Descentralização e DLT

O MVP **não usa blockchain nem contratos inteligentes**, por decisão de projeto:

- O problema do Quitanda é de **leitura e cálculo** sobre dados já registrados pelos bancos. Não há transferência de valor, liquidação nem ativo a tokenizar, que é onde DREX e tokenização agregam.
- A confiança no dado vem da instituição detentora e do consentimento do Open Finance, que já é um arranjo regulado e centralizado no Banco Central. Uma DLT não aumentaria essa confiança.
- A LGPD exige eliminação dos dados. Gravar dado pessoal financeiro numa cadeia imutável conflitaria com o direito de eliminação do art. 18.

O requisito que mais se aproxima de uma DLT é a **trilha de auditoria imutável** do consentimento. Hoje a imutabilidade é imposta pelo próprio banco de dados (só inserção). O ponto de extensão previsto é ancorar periodicamente o hash dessa trilha numa rede permissionada, como prova de que o histórico não foi reescrito, sem levar dado pessoal para a cadeia. Num cenário futuro com iniciação de pagamento, a liquidação via DREX seria o caminho natural.

### Contrato previsto (desenho, não implementado)

Nenhum contrato foi escrito, compilado ou implantado no MVP. A ancoragem da trilha seria estruturada assim:

| Elemento | Desenho previsto |
| --- | --- |
| Rede | Permissionada e compatível com EVM, como Hyperledger Besu, com nós de participantes autorizados. |
| Fora da cadeia | Rotina diária lê `audit_events` do período, calcula o HMAC-SHA-256 de cada registro, com chave guardada fora do banco, e monta a árvore de Merkle. |
| Na cadeia | Somente período, raiz, quantidade de eventos e data do registro. Nenhum dado pessoal, valor financeiro ou identificador de conta. |
| Verificação | Recalcular a raiz a partir da trilha e comparar com a registrada; divergência indica histórico alterado e gera alerta. |
| Isolamento | Interface na camada de aplicação e adaptador da rede na infraestrutura. As regras financeiras não mudam, e uma falha da rede deixa o período pendente sem bloquear o aplicativo. |

```solidity
interface IAncoraAuditoria {
    event AncoraRegistrada(uint32 indexed periodo, bytes32 raiz, uint32 eventos);

    /// Restrita ao papel de ancorador; recusa período já registrado.
    function registrar(uint32 periodo, bytes32 raiz, uint32 eventos) external;

    function consultar(uint32 periodo)
        external
        view
        returns (bytes32 raiz, uint32 eventos, uint64 registradoEm);
}
```

## 6. Segurança, LGPD, consentimento e autenticação

### Fluxo de consentimento

```mermaid
sequenceDiagram
  actor P as Pessoa
  participant W as App Quitanda
  participant A as API Quitanda
  participant G as Pluggy
  participant B as Banco
  P->>W: Conectar banco
  W->>A: POST /api/banking/connect-token
  A->>G: token curto (chaves só no servidor)
  W->>G: widget com token curto
  G->>B: consentimento e autenticação no banco
  B-->>G: autorizado (escopo e validade)
  W->>A: GET /api/banking/items/{id}
  A->>G: relê a conexão e confere o dono
  A-->>W: instituição, dados, validade, finalidade
  P->>W: Confirmar e ativar
  W->>A: POST /api/banking/connections
  A->>A: registra concessão na trilha e sincroniza
```

Se a conexão não foi criada para o login que fez o pedido, a tentativa é registrada como acesso negado. Recusar na confirmação revoga o consentimento sem importar nada.

### OAuth2 e JWT

- **OAuth2 com PKCE** é executado pelo agregador junto à instituição detentora; o Quitanda nunca recebe a senha bancária. Na participação direta no Open Finance, passa a ser do Quitanda no perfil de segurança FAPI.
- **JWT não é usado** na sessão da aplicação, por decisão documentada (seção 4): sessão opaca em cookie `HttpOnly` e `SameSite=Lax`, com apenas o hash do token no banco. Na participação direta, JWS e tokens de acesso das instituições entram no perímetro do Quitanda.
- **Passkeys (WebAuthn):** desafio de uso único; a chave privada nunca sai do aparelho.
- Senhas com scrypt nos parâmetros da OWASP; links de e-mail e de redefinição com código de uso único, guardado só como hash.

### LGPD

| Exigência | Implementação |
| --- | --- |
| Base legal e finalidade | Consentimento do titular no Open Finance; dados usados só para os cálculos da própria pessoa. |
| Minimização | Sem senha bancária, número completo de cartão ou CVV; arquivos lidos no navegador. |
| Transparência | Painel de consentimentos e Histórico de acessos. |
| Revogação e retenção | Desconectar revoga no provedor; vencido o consentimento, os dados da conexão são apagados por padrão. |
| Direitos do titular (art. 18) | Acesso pelo painel, portabilidade pela exportação JSON, eliminação pela exclusão de conta. |
| Segregação | Conexões sempre pessoais; toda consulta filtrada por dono ou pela banca da qual o login é membro. |
| Rastreabilidade | Trilha imutável de concessão, consulta, revogação, vencimento, apagamento e tentativa negada, sem valores. |

Política de privacidade e termos de uso públicos em `/#/privacidade` e `/#/termos`.

## 7. Integração das APIs RESTful com o frontend

O frontend (React + Vite) consome a API própria em JSON, autenticada por cookie de sessão; a API consome a Pluggy com chave de API obtida pelas credenciais do servidor. O navegador recebe apenas um token curto para abrir o widget.

| Verbo | Recurso | Função |
| --- | --- | --- |
| POST | `/api/auth/register`, `/api/auth/login` | Cria conta ou entra com senha. |
| POST | `/api/passkeys/login/options`, `/verify` | Login por passkey. |
| GET | `/api/state` | Estado do mês da banca: saldo, contas, cartões, plano. |
| POST | `/api/banking/connect-token` | Token curto para o widget. |
| GET | `/api/banking/items/{id}` | Dados da tela de confirmação. |
| POST | `/api/banking/items/{id}/reject` | Recusa e revoga o consentimento. |
| POST / GET | `/api/banking/connections` | Ativa a conexão / lista conexões com validade e escopo. |
| POST | `/api/banking/connections/{id}/sync` | Sincroniza sob demanda. |
| DELETE | `/api/banking/connections/{id}` | Revoga, com opção de apagar os dados importados. |
| GET | `/api/banking/audit` | Histórico de acessos. |
| POST | `/api/banking/webhook` | Aviso autenticado do provedor. |
| POST | `/api/account/delete` | Exclui a conta, revogando as conexões antes. |
| GET | `/api/export` | Exporta a banca em JSON. |
| GET / POST / DELETE | `/api/messages` | Histórico, nova pergunta e nova conversa no Conversar. |

Erros com código HTTP e corpo JSON padronizado (400, 401, 403, 409, 413, 422, 429, 502). Contrato completo no DAS.

## 8. Riscos, viabilidade técnica e complexidade

### Riscos

| Risco | Mitigação |
| --- | --- |
| Bancos reais dependem do contrato de produção com o agregador | Piloto com Sandbox e MeuPluggy; servidor preparado para Open Finance regulado. |
| Limites do provedor (120 dias, 500 transações por sincronização) | Nada é aplicado acima do limite; histórico antigo pela importação de extrato. |
| Provedor indisponível na apresentação | Importação manual por CSV, OFX e PDF; demonstração ensaiada antes. |
| Cifragem em repouso ainda não implantada | Dados reais pelo MeuPluggy só para e-mails autorizados, até a migração de infraestrutura com volume cifrado e chave externa. |

### Complexidade

| Frente | Complexidade | Por quê |
| --- | --- | --- |
| Sincronização do cartão | Alta | Fatura, parcelas, pendentes e pagamentos têm convenções próprias; erro gera dupla contagem. |
| Concorrência e atomicidade | Alta | Sincronização, webhook e desconexão podem coincidir; exige reserva com prazo e lote único. |
| Isolamento entre bancas | Média | Toda consulta respeita dono e espaço, inclusive com parâmetros manipulados. |
| Consentimento e auditoria | Média | Confirmação, vencimento, revogação, descarte e registro acontecem juntos. |
| Passkeys | Média | Domínio, origem e desafio precisam bater entre navegador e servidor. |

O que tornou o MVP viável: Sandbox do agregador, escopo só de leitura (sem movimentação financeira), imagem de contêiner única com migrações, agendamento e backup, e bibliotecas consolidadas (SimpleWebAuthn, PDF.js, widget oficial da Pluggy).

## Como rodar

Requer Node.js 24 (validado no 24.11.0).

```powershell
cd app
npm ci
npm run dev
```

- **Interface:** http://localhost:5173/
- **API:** http://127.0.0.1:8787/api

`npm run dev` aplica as migrações locais e inicia Vite e a API no ambiente emulado da Cloudflare, sem login na Cloudflare. O banco local fica em `app/.wrangler/state/`, fora do Git. Passkeys exigem `localhost`, não endereço IP.

### Modo demonstração

```powershell
cd app
npm run demo
```

Abre http://localhost:5174/ com banco próprio (`app/.wrangler/demo/`). Só os bancos fictícios da Pluggy aparecem em **Conectar banco** (Pluggy Bank, usuário `user-ok`, senha `password-ok`). Num servidor, o mesmo comportamento exige `QUITANDA_DEMO=true` no ambiente e `VITE_QUITANDA_DEMO=1` no build.

A integração bancária requer `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` no servidor. Sem elas, a interface informa a configuração pendente e a importação manual continua disponível. Detalhes em [Open Finance](docs/open-finance.md).

### Verificação

```powershell
cd app
npm run build
npm run lint
npm test
npm run test:e2e
npm run format:check
```

São 109 testes de unidade (108 aprovados e 1 opcional, que depende de um extrato real) e 24 cenários de navegador. Os testes de navegador usam o Edge instalado e iniciam os servidores se necessário. O roteiro de demonstração (QA-01 a QA-14) está no DAS.

## Regras dos números

- Saldo = saldo inicial + receitas recebidas − despesas da conta até hoje. Compra no cartão só sai do saldo quando a fatura é paga, e crédito lançado no cartão não é receita. Com banco conectado, usa o disponível informado pelo banco, mais o saldo inicial manual e os lançamentos manuais não associados ao banco.
- Receita mensal prevista serve para projeções; não antecipa receitas no saldo.
- Orçamento de gastos exclui Dívidas (reserva separada), Investimentos e parcelas de cartão a partir da 2ª.
- Pagar uma conta gera um gasto e remove sua reserva na mesma transação; repetir a mesma solicitação de pagamento de cartão não registra outro pagamento.
- Quitação começa no próximo mês e vai até 360 meses, sem novas compras, tarifas, multas ou mínimos. Seguindo as faturas, parcelas não recebem juros e o que está fora delas usa a taxa cadastrada. Antecipando, a simulação usa a taxa cadastrada e não considera descontos do banco.

## Documentação

- [Documento de Arquitetura de Software (DAS)](docs/das/main.tex)
- [Arquitetura e decisões](docs/architecture.md)
- [Open Finance: configuração, segurança e limites](docs/open-finance.md)
- [Publicar num servidor próprio com Docker](docs/deploy-vps.md)
- [Publicar na Cloudflare](docs/cloudflare.md)
- [Cobertura do protótipo](docs/design.md) e [Figma: Quitanda Telas](https://www.figma.com/design/KcFTKfAlr8zpQMIDFUj8Fq/Quitanda-Telas?node-id=0-1)
