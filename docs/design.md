# Referência e cobertura visual

Referência: Figma Quitanda Telas e o PDF exportado pelo usuário, com 73 páginas. A imagem do protótipo é usada para conferência; a interface é composta por componentes React interativos e assets locais.

| Área | Referência no PDF | Implementação |
| --- | --- | --- |
| Visão geral | 10–11, 37–38 | Painel de saldo diário, quitação, contas e dicas; composição própria para celular |
| Cartões | 12, 17, 39–40, 45 | Lista e detalhe no computador; seleção e retorno no celular; opções de simulação e confirmação |
| Plano | 13, 18–19, 41, 46–47 | Cronograma, marcos agrupados, pagamentos, estratégia e painel de orçamento |
| Projeção | 14, 42 | Saldo futuro, mês apertado, gráfico e cenários com premissas explícitas |
| Gastos | 15, 43 | Filtros compactos, agrupamento diário, sugestões e limites por categoria |
| Conversar | 16, 44 | Mensagens, sugestões, compositor e nova conversa |
| Ajustes | 24 | Contas/cadastros, integrantes, privacidade e aparência |
| Entrada e convites | 2, 7, 21, 31, 49, 52 | Escolha inicial, autenticação real, convite em diálogo e aceitação com login próprio |

Conferência em 1280 × 800, 393 × 852 e 768 × 1024, além do tema escuro. Testes verificam ausência de rolagem horizontal, campo de busca contido, cartão no celular, foco/Escape nos diálogos e fluxos de importação/convite. Capturas de QA e renders do PDF ficam apenas na pasta ignorada `.design-review/`.

## Diferenças funcionais deliberadas

- A conexão Open Finance usa Pluggy e exige credenciais no servidor e consentimento bancário. A entrada usa e-mail/senha; identidade trazida do banco e biometria não foram implementadas. Os cartões do plano continuam manuais; veja [cobertura da integração](open-finance.md).
- O casal pode compartilhar uma banca no aplicativo sem conta bancária conjunta. Dados pessoais não são somados automaticamente à banca compartilhada.
- Cartões usam saldos e taxas cadastrados. Os parcelamentos exibidos são simulações com taxa informada; contratar continua sendo uma ação no banco. O botão correspondente orienta atualizar os valores reais após a contratação.
- O plano oferece as estratégias implementadas de maior taxa e menor dívida. Não apresenta uma terceira estratégia otimizada com ofertas bancárias que não foram recebidas.
- A projeção usa receita, gastos previstos e pagamentos do plano. Não inventa intervalos estatísticos de confiança ou despesas futuras como o IPVA do exemplo.
- A conversa responde por regras e cálculos locais do servidor. Não apresenta análise por IA ou detecção de assinaturas inativas sem dados que as sustentem.
- Estados bancários de sincronização e reconexão refletem o provedor configurado. Notificações externas não foram implementadas. Importação inválida, carregamento, erros, convites e estados vazios usam o estado real da aplicação.

Os valores e nomes exemplificados no PDF não são dados iniciais do aplicativo. Testes usam contas isoladas; os extratos enviados não são incluídos no repositório.
