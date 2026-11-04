# Arquitetura e decisões do piloto

## Separação de responsabilidades

`app/shared/types.ts` define o contrato de dados entre interface e API. O frontend não importa implementações do Worker. Os cálculos financeiros são funções de domínio em `shared/finance.ts`, sem dependência de HTTP, React ou D1, e recebem cenários de teste em centavos. `worker/finance.ts` mantém os exports usados pelas rotas.

`worker/index.ts` é o ponto de composição: valida origem/método, autentica a sessão, resolve a banca e despacha os grupos de rotas. As rotas são separadas por autenticação, espaços/convites, registros financeiros, limites/categorias e consultas da conversa. `worker/importing.ts` conduz a importação incremental; a identidade das transações é uma função pura compartilhada em `shared/importIdentity.ts`.

`worker/validation.ts` valida os dados na fronteira HTTP, incluindo limites de tamanho, tipos, datas, categorias e centavos inteiros. `worker/scope.ts` resolve o alcance pessoal/compartilhado. `worker/resource.ts` verifica o autor antes de alterações.

`worker/snapshot.ts` depende da interface pequena `FinanceReader`, implementada por `repositories/D1FinanceRepository.ts`. Essa fronteira permite substituir a leitura de dados sem mudar os cálculos ou a apresentação. As escritas financeiras usam batches D1 atômicos; a lógica de concorrência fica próxima da operação correspondente.

Os adaptadores de CSV e PDF produzem o mesmo formato normalizado de lançamentos. O leitor de PDF.js é separado do parser puro do layout Nubank. Novos bancos devem ganhar adaptadores próprios e testes de reconciliação, em vez de flexibilizar silenciosamente o parser existente.

## Frontend

- Páginas usam os componentes existentes de cards, botões e dialogs.
- Formulários compartilham validação de apresentação, estado de envio e mensagens de erro.
- Controles recebem nomes e descrições acessíveis; os dialogs gerenciam foco e Escape por React Aria.
- Provider de dados controla sessão, banca, mês e carregamento. Mudanças de contexto cancelam requisições antigas com AbortController.
- Um snapshot só aparece se usuário, banca, espaço e mês correspondem ao contexto ativo.
- Alterações de membros são refletidas ao recarregar os dados. Atualização automática ocorre a cada minuto enquanto a página está visível e ao receber foco.
- Páginas, gráficos e leitor de PDF são carregados sob demanda. A fonte é local e limitada ao subconjunto latino.
- O PDF é extraído em um Web Worker. A leitura é cancelada ao trocar arquivo ou fechar o dialog.

A banca selecionada controla a apresentação, não concede acesso. A API decide o alcance de cada consulta e permite alterações apenas ao autor.

## Banco

- Usuários têm identidade própria; um integrante participa de uma banca compartilhada no piloto.
- Registros pessoais têm `space_id = NULL`; os compartilhados apontam para um espaço.
- Convites têm token aleatório de 256 bits, somente seu hash no banco, expiração e aceitação de uso único.
- Foreign keys e CHECKs protegem os vínculos, tipos, valores não negativos e intervalos de campos.
- Índices cobrem autor/data, espaço/data, sessões, membros e histórico de mensagens.
- Migrações são versionadas. Estado local e arquivos de credenciais são ignorados pelo Git.

Não há movimentação bancária real nem armazenamento de número completo de cartão, CVV ou senha de banco.

## Segurança implementada

- Senhas são processadas com scrypt, salt aleatório e comparação em tempo constante.
- Novas senhas usam N=16384, r=8, p=5, perfil de menor memória descrito pela [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt). Hashes do primeiro desenvolvimento são reconhecidos e atualizados no próximo login.
- A mudança de senha encerra as demais sessões. Tokens de sessão aleatórios são persistidos apenas como hash.
- A API exige origem correspondente nas mutações e rejeita solicitações cross-site.
- Há limites de tentativas por IP/e-mail, usuário, geração de convite e consultas da conversa.
- Corpo JSON tem limite de bytes durante a leitura, antes da desserialização.
- Consultas usam parâmetros; nomes de tabela/colunas dinâmicos ficam restritos a uniões internas.
- O frontend renderiza texto pelo React e não usa HTML arbitrário recebido de importações ou mensagens.
- A API não é cacheada. CSP, proteção contra framing e nosniff acompanham os assets.
- Arquivos originais não são enviados ao servidor na importação.

Os testes verificam isolamento entre usuários, acesso por convite, tentativa de alteração por outro integrante, origem inválida, valores fracionários indevidos, pagamentos concorrentes e reimportação do mesmo arquivo.

## Consistência financeira

Pagamentos de contas criam um único lançamento e marcam a conta como paga no mesmo batch. Repetir a confirmação retorna conflito, sem criar outro gasto.

Pagamentos de cartão têm uma chave de idempotência. Repetir a mesma solicitação retorna o registro existente. Pagamentos concorrentes que ultrapassariam a dívida são revertidos; o saldo devedor não fica negativo.

Editar metadados/saldo do cartão exige que o saldo ainda seja o mesmo de quando o formulário foi aberto. Se outro pagamento ocorrer, a edição é rejeitada para não desfazer silenciosamente o pagamento.

Linhas importadas têm duas proteções: arquivo/linha para repetição exata e identidade de conteúdo por banca para novas exportações do mesmo período. A identidade usa data, tipo original, centavos, descrição normalizada e ocorrência. Categoria e bytes do arquivo não fazem parte da identidade; categorias já ajustadas permanecem intactas. As ocorrências são numeradas antes de selecionar linhas, preservando transações legítimas iguais. Um índice único por banca protege também importações concorrentes e feitas por integrantes diferentes.

Imports antigos recebem identidades de conteúdo na primeira importação de um período sobreposto, no mesmo batch das inclusões. Esse processo não exclui duplicações históricas. Sem identificador único fornecido pelo banco, a comparação é conservadora para transações indistinguíveis; não corrige automaticamente alterações de valores ou descrições feitas pelo banco.

Limites por categoria usam chave `(subject, month, category)` e não alteram o orçamento global. A associação de um lançamento a um cartão valida a banca do registro real, inclusive se o chamador trocar o parâmetro `scope`. Associar um cartão não altera sua dívida nem registra pagamento.

A leitura de PDF só libera a prévia quando os totais extraídos conferem. Os testes de parser usam dados sintéticos. O PDF real fornecido foi lido localmente para verificar o adaptador, sem criar fixture privada no repositório ou confirmar importação.

## Limites conhecidos

O piloto ainda carrega todo o histórico de lançamentos da banca para compor seu estado; paginação e agregações SQL são necessárias para crescer com históricos grandes. Os índices e o carregamento sob demanda já estão presentes, mas não foi executado teste de carga de produção.

Open Finance possui adaptador HTTP exclusivo no servidor e serviço de sincronização com cliente injetável. O serviço valida o titular remoto, busca páginas completas antes de gravar e usa bloqueio temporário com identificador para impedir sincronizações concorrentes. Lançamentos são gravados em lote JSON em uma transação D1, preservando categorias e associando extratos compatíveis. Saldo do banco substitui a base anterior; não soma novamente movimentos já refletidos no saldo. [Configuração e cobertura](open-finance.md).

A autenticação ainda não tem verificação de e-mail nem recuperação de senha por e-mail. O aplicativo não tem integração bancária automática ou IA generativa. A simulação financeira depende dos valores e taxas cadastrados e não reproduz todas as regras de uma instituição.

O plano de CPU/memória do Cloudflare deve ser validado no ambiente remoto, sobretudo para o hash de senhas. Os testes locais usam o runtime emulado, sem comprovar desempenho ou custos de produção.

A conferência visual continuou com o PDF do protótipo, incluindo desktop, celular e tablet. [Cobertura e diferenças funcionais](design.md) registra os limites das integrações bancárias e das simulações.
