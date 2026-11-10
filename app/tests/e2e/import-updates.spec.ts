import { test, expect, request, type APIRequestContext } from '@playwright/test'
import { identifyImportRows } from '../../shared/importIdentity'
import { localToday } from '../../src/lib/money'
import { qaHeaders } from '../support/headers'

const origin = 'http://127.0.0.1:5173'
const today = localToday()
async function account(name: string) {
  const api = await request.newContext({ baseURL: origin, extraHTTPHeaders: qaHeaders() })
  expect(
    (
      await api.post('/api/auth/register', {
        data: {
          name,
          email: `import-${crypto.randomUUID()}@example.test`,
          password: 'Uma-frase-de-importacao-2026!',
        },
      })
    ).status(),
  ).toBe(201)
  return api
}
const transaction = {
  date: today,
  kind: 'expense' as const,
  amount: 5000,
  description: 'Mercado da praça',
  category: 'Outros',
}
async function importFile(
  api: APIRequestContext,
  file: string,
  descriptions: string[],
  scope = 'minha',
) {
  const rows = identifyImportRows(
    descriptions.map((description) => ({ ...transaction, description })),
  )
  const response = await api.post(`/api/import?scope=${scope}`, {
    data: { entries: rows.map((row, index) => ({ ...row, sourceKey: `${file}:row${index}` })) },
  })
  expect(response.status(), await response.text()).toBe(201)
  return response.json()
}

test('extrato atualizado: outro arquivo do mesmo mês acrescenta só ocorrências novas e preserva categorias', async () => {
  const api = await account('Extrato atualizado QA')
  expect(
    (await importFile(api, 'exportacao-1', ['Mercado da praça', 'Mercado da praça', 'Internet']))
      .imported,
  ).toBe(3)
  const before = await (await api.get('/api/state')).json()
  const edited = before.entries.find(
    (entry: { description: string }) => entry.description === 'Mercado da praça',
  )
  expect(
    (
      await api.patch(`/api/entries/${edited.id}/category`, { data: { category: 'Mercado' } })
    ).status(),
  ).toBe(200)
  const updated = [
    'Internet',
    '  MERCADO   DA PRAÇA ',
    'Mercado da praça',
    'Mercado da praça',
    'Conta de luz',
  ]
  expect((await importFile(api, 'exportacao-2-com-outros-bytes', updated)).imported).toBe(2)
  expect((await importFile(api, 'exportacao-3-novamente', updated)).imported).toBe(0)
  const after = await (await api.get('/api/state')).json()
  expect(after.entries).toHaveLength(5)
  expect(after.entries.find((entry: { id: string }) => entry.id === edited.id).category).toBe(
    'Mercado',
  )
  expect(
    (await importFile(api, 'exportacao-parcial', ['Conta de luz', 'Nova despesa'])).imported,
  ).toBe(1)
  await api.dispose()
})

test('extratos concorrentes e importação pelos dois membros não duplicam a mesma banca', async () => {
  const alice = await account('Alice importação QA')
  const bob = await account('Bruno importação QA')
  expect(
    (await alice.post('/api/spaces', { data: { name: 'Importação compartilhada QA' } })).status(),
  ).toBe(201)
  const token = (await (await alice.post('/api/invites', { data: {} })).json()).token
  expect((await bob.post('/api/invites/accept', { data: { token } })).status()).toBe(200)
  const results = await Promise.all([
    importFile(alice, 'alice-export', ['Mercado da praça', 'Internet'], 'nossa'),
    importFile(bob, 'bob-export', ['Mercado da praça', 'Internet'], 'nossa'),
  ])
  expect(results.reduce((sum, result) => sum + result.imported, 0)).toBe(2)
  expect((await (await alice.get('/api/state?scope=nossa')).json()).entries).toHaveLength(2)
  expect((await importFile(bob, 'bob-private', ['Mercado da praça'])).imported).toBe(1)
  await Promise.all([alice.dispose(), bob.dispose()])
})

test('prévia de nova exportação marca os antigos e seleciona somente os novos', async ({
  page,
}) => {
  const api = await account('Prévia incremental QA')
  await importFile(api, 'primeiro', ['Mercado da praça'])
  await page.context().addCookies((await api.storageState()).cookies)
  await page.goto('/#/gastos?importar=1')
  const csv = `data;descricao;valor;categoria;tipo\n${today};Mercado da praça;-50,00;Outros;gasto\n${today};Mercado da praça;-50,00;Outros;gasto\n${today};Internet;-50,00;Outros;gasto\n`
  await page.getByLabel('Arquivos do extrato').setInputFiles({
    name: 'nova-exportacao.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf8'),
  })
  await expect(page.getByText('Já importado', { exact: true })).toHaveCount(1)
  await expect(page.getByLabel('Importar lançamento 1', { exact: true })).toBeDisabled()
  await expect(page.getByLabel('Importar lançamento 2', { exact: true })).toBeChecked()
  await page.getByRole('button', { name: 'Importar 2 lançamento(s)', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await (await api.get('/api/state')).json()).entries).toHaveLength(3)
  await api.dispose()
})
