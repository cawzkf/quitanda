/** Topics the Conversar can answer: how-to help, or a data intent answered with the user's numbers. */
export type HelpTopic = {
  id: string
  title: string
  terms: string
  answer?: string
  intent?: string
}

export const helpTopics: HelpTopic[] = [
  {
    id: 'limite-diario',
    intent: 'limite-diario',
    title: 'Quanto posso gastar por dia?',
    terms: 'quanto posso gastar hoje por dia limite diario disponivel gastar hoje',
  },
  {
    id: 'orcamento-restante',
    intent: 'orcamento-restante',
    title: 'Quanto ainda posso gastar este mês?',
    terms: 'quanto ainda resta sobrou orcamento restante gastar mes',
  },
  {
    id: 'gastos',
    intent: 'gastos',
    title: 'Onde estou gastando mais?',
    terms: 'gastos gastei despesas categoria categorias onde gastando mais maiores',
  },
  {
    id: 'receitas',
    intent: 'receitas',
    title: 'Quanto recebi este mês?',
    terms: 'receita receitas recebi recebido salario renda entrou',
  },
  {
    id: 'projecao',
    intent: 'projecao',
    title: 'Como fica meu saldo nos próximos meses?',
    terms: 'projecao previsao futuro proximos meses saldo futuro como fica',
  },
  {
    id: 'dividas',
    intent: 'dividas',
    title: 'Qual cartão pagar primeiro?',
    terms: 'divida dividas cartao pagar primeiro quitar quitacao juros quando acaba',
  },
  {
    id: 'contas',
    intent: 'contas',
    title: 'Quais contas vão vencer?',
    terms: 'contas vencer vencimento vencidas boletos atrasadas compromissos',
  },
  {
    id: 'saldo',
    intent: 'saldo',
    title: 'Qual é o meu saldo?',
    terms: 'saldo dinheiro conta tenho disponivel reserva',
  },
  {
    id: 'importar-extrato',
    title: 'Como importo meu extrato?',
    terms: 'importar extrato arquivo ofx pdf csv planilha banco subir carregar',
    answer:
      'Em Gastos, toque em Importar extrato e escolha o arquivo. Aceito OFX, que quase todo banco exporta no app ou no internet banking, o PDF do extrato de conta do Nubank e CSV no modelo da Quitanda (dá pra baixar o modelo na mesma tela). O arquivo é lido no seu navegador; você revisa tipos e categorias e só os lançamentos confirmados são salvos. Reimportar o mesmo período não duplica nada.',
  },
  {
    id: 'novo-lancamento',
    title: 'Como registro um gasto ou uma receita?',
    terms: 'registrar adicionar lancar novo gasto receita lancamento anotar despesa manual',
    answer:
      'Em Gastos, use Novo gasto ou Nova receita. Na Visão geral também tem Novo gasto e Registrar uma receita. Informe descrição, valor, categoria, data e, se foi no cartão, qual cartão.',
  },
  {
    id: 'editar-lancamento',
    title: 'Como edito ou apago um lançamento?',
    terms: 'editar alterar corrigir apagar excluir remover lancamento gasto errado',
    answer:
      'Em Gastos, toque no nome do lançamento para editar. Para apagar, toque em Editar no alto da tela, selecione os lançamentos e use Excluir. Lançamentos que vieram do banco seguem o extrato: neles você muda só a categoria.',
  },
  {
    id: 'categoria',
    title: 'Como mudo a categoria de um gasto?',
    terms: 'categoria mudar trocar classificar sem categoria etiqueta sugestao',
    answer:
      'Em Gastos, toque no ícone de etiqueta ao lado do valor e escolha a categoria. Quando o gasto veio do banco, a escolha vale para os outros gastos do mesmo estabelecimento. Gastos sem categoria aparecem com uma sugestão, que você aceita com um toque.',
  },
  {
    id: 'gasto-pontual',
    title: 'O que é gasto pontual?',
    terms: 'pontual unico excecao gasto grande uma vez ritmo inflar projecao',
    answer:
      'É um gasto que não se repete, como uma matrícula ou um conserto. Ele conta no mês, mas não entra no ritmo de gasto usado pela projeção. Para marcar, abra o lançamento em Gastos e ative Gasto pontual.',
  },
  {
    id: 'movimentacao-interna',
    title: 'O que é movimentação interna?',
    terms: 'movimentacao interna transferencia propria pix credito minhas contas investimento',
    answer:
      'É dinheiro que só passa pelas suas contas, como o crédito do Pix no crédito ou uma transferência entre contas suas. Ela não conta como receita nem como gasto. O par do Pix no crédito é marcado sozinho; o custo real aparece nas parcelas do cartão.',
  },
  {
    id: 'limites',
    title: 'Como defino limite por categoria?',
    terms: 'limite categoria definir teto meta mercado restaurante controlar',
    answer:
      'Em Gastos, no painel Limites do mês, toque em Editar e informe o valor de cada categoria. A barra fica laranja perto do limite e vermelha quando passa.',
  },
  {
    id: 'contas-a-pagar',
    title: 'Como cadastro uma conta a pagar?',
    terms: 'cadastrar conta pagar boleto aluguel luz internet vencimento lembrete marcar paga',
    answer:
      'Na Visão geral, em Próximas contas, toque em Adicionar conta. O valor fica reservado no gasto por dia até você marcar como paga. Marque como paga só depois de pagar no banco.',
  },
  {
    id: 'cartoes',
    title: 'Como cadastro um cartão?',
    terms: 'cadastrar adicionar cartao credito fatura limite fechamento vencimento taxa',
    answer:
      'Em Cartões, toque em Adicionar cartão e informe o saldo devedor, o limite, a taxa de juros ao mês, o dia de vencimento e o de fechamento. Com isso o plano de quitação e a verificação de limite dos desejos ficam certos.',
  },
  {
    id: 'plano-estrategia',
    title: 'Como funciona o plano de quitação?',
    terms: 'plano quitacao estrategia avalanche bola neve maior juro menor divida ordem reserva',
    answer:
      'O plano simula mês a mês a dívida de cada cartão, com os juros de cada um, usando a reserva para dívidas. Em Em que ordem pagar você escolhe Maior juro primeiro, que paga menos juros, ou Menor dívida primeiro, que zera cartões mais cedo. A reserva muda em Ajustar orçamento.',
  },
  {
    id: 'orcamento',
    title: 'Onde informo renda e orçamento?',
    terms: 'renda salario orcamento definir configurar ajustar reserva dividas mensal',
    answer:
      'Toque em Ajustar orçamento, no Plano de quitação, na Projeção ou na Visão geral. Lá você informa a renda mensal, o orçamento de gastos e a reserva para dívidas. Na Nossa banca esses valores são os do casal.',
  },
  {
    id: 'gasto-por-dia',
    title: 'Como é calculado o gasto por dia?',
    terms: 'calculado calculo como funciona gasto por dia limite diario zerado porque',
    answer:
      'É o saldo do banco menos as contas a vencer no mês e o que falta da reserva para dívidas, dividido pelos dias que faltam, sem passar do orçamento que ainda resta. Receita que ainda não entrou não conta. Se zerou, a resposta de "quanto posso gastar por dia?" explica o motivo.',
  },
  {
    id: 'desejos',
    title: 'Como funcionam os desejos?',
    terms: 'desejo desejos comprar compra cabe planejar quero',
    answer:
      'Em Desejos, toque em Novo desejo e informe preço, data e como vai pagar. O app confere o limite do cartão, a parcela e o saldo dos meses seguintes e diz se cabe, se cabe mas aperta ou se ainda não cabe. Simular na projeção mostra o efeito da compra no gráfico.',
  },
  {
    id: 'juros-escondidos',
    title: 'Parcelado sem juros vale a pena?',
    terms: 'parcelado sem juros vista desconto vale pena compensa juros escondidos parcelar',
    answer:
      'Cadastre o desejo como parcelado e informe também o preço à vista. O app calcula a taxa de juros escondida nas parcelas (a taxa que faz as parcelas valerem o preço à vista hoje), mostra quanto você economiza à vista e a partir de qual rendimento parcelar compensa.',
  },
  {
    id: 'olhinho',
    title: 'Como escondo um desejo da Nossa banca?',
    terms: 'esconder ocultar olho olhinho privado sumir mostrar desejo nossa banca parceiro',
    answer:
      'Na Minha banca, em Desejos, toque no olhinho do desejo. Olho fechado: só você vê. Olho aberto: aparece na Nossa banca. Funciona quando você mostra a sua banca na Nossa banca.',
  },
  {
    id: 'nossa-banca',
    title: 'O que é a Nossa banca?',
    terms: 'nossa banca casal juntos compartilhar dividir contas casa parceiro namorado conjunta',
    answer:
      'É uma banca compartilhada para organizar as contas da casa com outra pessoa. O que é lançado com a Nossa banca selecionada fica visível para os dois. Cada um tem a sua Minha banca, que só aparece lá se a pessoa ativar Mostrar minha banca na Nossa banca, em Ajustes.',
  },
  {
    id: 'convidar',
    title: 'Como convido alguém para a Nossa banca?',
    terms: 'convidar convite chamar adicionar pessoa entrar nossa banca link casal parceiro',
    answer:
      'Toque no botão de convidar, ao lado do seu nome na barra lateral, ou em Ajustes, em Criar ou entrar na Nossa banca. Crie a banca e envie o link de convite. A outra pessoa entra com a própria conta.',
  },
  {
    id: 'conectar-banco',
    title: 'Como conecto meu banco?',
    terms: 'conectar banco open finance automatico sincronizar pluggy integrar',
    answer:
      'A conexão automática é pelo Open Finance, em Ajustes, em Conectar banco, com o seu consentimento. Ela ainda está liberada só para algumas contas. Enquanto isso, importe o extrato em OFX, PDF do Nubank ou CSV.',
  },
  {
    id: 'exportar',
    title: 'Como exporto meus dados?',
    terms: 'exportar baixar dados backup copia json',
    answer:
      'Em Ajustes, em Seus dados, toque em Exportar. Sai um arquivo com a banca e o mês selecionados.',
  },
  {
    id: 'excluir-conta',
    title: 'Como excluo minha conta?',
    terms: 'excluir apagar deletar conta encerrar cancelar sair app dados',
    answer:
      'Em Ajustes, toque em Excluir minha conta e confirme com a senha. Seus dados são apagados; cópias de segurança somem em até 14 dias.',
  },
  {
    id: 'acesso',
    title: 'Como mudo a senha ou uso biometria?',
    terms: 'senha trocar mudar esqueci biometria digital rosto passkey login entrar acesso',
    answer:
      'Em Ajustes, em Privacidade e segurança, você troca a senha e cadastra a biometria do aparelho. Se esqueceu a senha, use Esqueci minha senha na tela de entrada.',
  },
  {
    id: 'privacidade',
    title: 'Meus dados estão seguros?',
    terms: 'seguro seguranca privacidade dados quem ve vende lgpd',
    answer:
      'Os dados ficam no servidor da Quitanda, com acesso só por HTTPS e senha cifrada. Não vendemos dados e não usamos publicidade. A Conversar calcula as respostas com os seus registros, sem IA externa. Os detalhes estão na Política de privacidade, em Ajustes.',
  },
  {
    id: 'conversar',
    title: 'O que posso perguntar aqui?',
    terms: 'ajuda perguntar posso fazer funciona conversa duvida',
    answer:
      'Pergunte sobre os seus números (quanto posso gastar por dia, onde estou gastando mais, quais contas vão vencer, qual cartão pagar primeiro) ou sobre como usar o app (importar extrato, esconder um desejo, convidar alguém). Eu aprendo o seu jeito de perguntar com o tempo.',
  },
]

const STOPWORDS = new Set(
  'a o as os um uma uns umas de do da dos das em no na nos nas por pra para pro com sem e ou que se me meu minha meus minhas eu voce vc ta to esta isso esse essa este esta aqui la ja nao sim mais muito pouco ao aos qual quais quando como onde porque pq ser ter tem foi sao era fica the q estou estamos estao estava estavam vou vai vamos quero queria preciso precisa sei faz fazer faco tenho temos pode posso podemos devo deve dar da fiz agora entao tipo ai'.split(
    ' ',
  ),
)

const SYNONYMS: string[][] = [
  ['esconder', 'ocultar', 'sumir', 'privado', 'olho', 'olhinho', 'invisivel'],
  ['importar', 'subir', 'carregar', 'enviar', 'upload', 'anexar'],
  ['extrato', 'arquivo', 'ofx', 'csv', 'planilha'],
  ['apagar', 'excluir', 'deletar', 'remover', 'tirar'],
  ['editar', 'alterar', 'corrigir', 'mudar', 'trocar'],
  ['divida', 'devendo', 'debito', 'quitar', 'quitacao'],
  ['gasto', 'despesa', 'compra', 'gastei'],
  ['receita', 'salario', 'renda', 'ganho', 'entrada'],
  [
    'casal',
    'parceiro',
    'parceira',
    'namorado',
    'namorada',
    'marido',
    'esposa',
    'esposo',
    'conjunta',
  ],
  ['dinheiro', 'grana', 'saldo'],
  ['biometria', 'digital', 'rosto', 'passkey'],
  ['convidar', 'convite', 'chamar'],
  ['parcelado', 'parcelar', 'parcela', 'prestacao', 'vezes'],
]

export const normalizeText = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const SUFFIXES = [
  'amento',
  'acoes',
  'ando',
  'endo',
  'indo',
  'ado',
  'ido',
  'ar',
  'er',
  'ir',
  'ei',
  'ou',
  'am',
  'em',
  'o',
  'a',
  'e',
]

/** Light Portuguese stemmer: plurals and common verb endings, keeping at least four letters. */
export function stem(word: string) {
  let value = word.replace(/oes$/, 'ao').replace(/aes$/, 'ao')
  if (value.length > 4 && value.endsWith('s')) value = value.slice(0, -1)
  for (const suffix of SUFFIXES)
    if (value.endsWith(suffix) && value.length - suffix.length >= 4)
      return value.slice(0, -suffix.length)
  return value
}

const synonymOf = new Map<string, string>()
for (const group of SYNONYMS) for (const word of group) synonymOf.set(stem(word), stem(group[0]))

/** Normalized, stemmed tokens with synonyms folded into one canonical stem. */
export function tokens(text: string) {
  return (normalizeText(text).match(/[a-z0-9]+/g) ?? [])
    .filter((word) => !STOPWORDS.has(word) && word.length > 1)
    .map((word) => {
      const root = stem(word)
      return synonymOf.get(root) ?? root
    })
}

/** Restricted Damerau-Levenshtein distance, stopping early past `limit`. */
function distance(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) rows[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
      best = Math.min(best, rows[i][j])
    }
    if (best > limit) return limit + 1
  }
  return rows[a.length][b.length]
}

type Indexed = { topic: HelpTopic; terms: Map<string, number>; length: number }

const index: Indexed[] = helpTopics.map((topic) => {
  const words = [
    ...tokens(topic.title),
    ...tokens(topic.title),
    ...tokens(topic.terms),
    ...tokens(topic.terms),
    ...tokens(topic.answer ?? ''),
  ]
  const terms = new Map<string, number>()
  for (const word of words) terms.set(word, (terms.get(word) ?? 0) + 1)
  return { topic, terms, length: words.length }
})
const averageLength = index.reduce((sum, item) => sum + item.length, 0) / index.length
const documentFrequency = new Map<string, number>()
for (const item of index)
  for (const word of item.terms.keys())
    documentFrequency.set(word, (documentFrequency.get(word) ?? 0) + 1)
export const vocabulary = new Set(documentFrequency.keys())

/** Maps an unknown word to the closest known stem when it looks like a typo. */
function correct(word: string) {
  if (vocabulary.has(word) || word.length < 5) return word
  const limit = word.length >= 8 ? 2 : 1
  let best = word
  let bestDistance = limit + 1
  for (const known of vocabulary) {
    const d = distance(word, known, limit)
    if (d < bestDistance) {
      best = known
      bestDistance = d
    }
  }
  return best
}

/** Words learned from one person's earlier questions: word, then topic id, then weight. */
export type LearnedVocabulary = Map<string, Map<string, number>>

export type HelpMatch = { topic: HelpTopic; score: number }

/** BM25 ranking over the help topics, plus a boost for words this person used for a topic before. */
export function searchHelp(query: string, learned: LearnedVocabulary = new Map()): HelpMatch[] {
  const raw = tokens(query)
  const words = raw.map(correct)
  const scores = index.map((item) => {
    let score = 0
    for (const word of new Set(words)) {
      const frequency = item.terms.get(word)
      if (!frequency) continue
      const df = documentFrequency.get(word)!
      const idf = Math.log(1 + (index.length - df + 0.5) / (df + 0.5))
      score +=
        (idf * frequency * 2.2) / (frequency + 1.2 * (0.25 + (0.75 * item.length) / averageLength))
    }
    for (const word of new Set(raw))
      score += Math.min(3, (learned.get(word)?.get(item.topic.id) ?? 0) * 0.8)
    return { topic: item.topic, score }
  })
  return scores.filter((match) => match.score > 0).sort((a, b) => b.score - a.score)
}

/** A match counts when it is strong and clearly ahead of the next one. */
export function confident(matches: HelpMatch[]) {
  const [first, second] = matches
  if (!first || first.score < 2.4) return null
  return !second || first.score >= second.score * 1.15 ? first : null
}

/** Words of a question worth remembering for a topic: content words only. */
export const learnableWords = (query: string) =>
  [...new Set(tokens(query))].filter((word) => word.length >= 3)
