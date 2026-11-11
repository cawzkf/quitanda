import { test } from 'node:test'
import assert from 'node:assert/strict'
import { confident, searchHelp } from '../shared/help.ts'

const topicOf = (question: string) => confident(searchHelp(question))?.topic.id ?? null

test('ajuda: entende a mesma dúvida escrita de jeitos diferentes', () => {
  // Arrange
  const cases: [string, string][] = [
    ['Como importo meu extrato?', 'importar-extrato'],
    ['dá pra subir o arquivo ofx do itau?', 'importar-extrato'],
    ['como inportar extrato', 'importar-extrato'],
    ['como escondo o desejo do meu namorado', 'olhinho'],
    ['quero ocultar um desejo da nossa banca', 'olhinho'],
    ['o que é movimentação interna?', 'movimentacao-interna'],
    ['como cadastro um cartão de crédito', 'cartoes'],
    ['parcelado sem juros vale a pena?', 'juros-escondidos'],
    ['como convido minha esposa', 'convidar'],
    ['esqueci minha senha', 'acesso'],
    ['como apago um lançamento errado', 'editar-lancamento'],
    ['o que é gasto pontual', 'gasto-pontual'],
  ]

  // Act
  const found = cases.map(([question]) => topicOf(question))

  // Assert
  assert.deepEqual(
    found,
    cases.map(([, topic]) => topic),
  )
})

test('ajuda: pergunta sem relação com o app não força resposta', () => {
  // Arrange
  const question = 'qual a capital da França'

  // Act
  const topic = topicOf(question)

  // Assert
  assert.equal(topic, null)
})
