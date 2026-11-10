import { test, expect, request, type APIRequestContext } from '@playwright/test'
import { localToday } from '../../src/lib/money'
import type { Snapshot } from '../../shared/types'
import { qaHeaders } from '../support/headers'

const origin = 'http://127.0.0.1:5173'
const password = 'Uma-frase-de-teste-2026!'
const today = localToday()
async function register(name: string) {
  const context = await request.newContext({
    baseURL: origin,
    extraHTTPHeaders: qaHeaders(),
  })
  const email = `qa-${crypto.randomUUID()}@example.test`
  const response = await context.post('/api/auth/register', { data: { name, email, password } })
  expect(response.status(), await response.text()).toBe(201)
  return { context, email, user: (await response.json()).user }
}
async function state(context: APIRequestContext, scope = 'minha'): Promise<Snapshot> {
  const response = await context.get(`/api/state?scope=${scope}`)
  expect(response.status(), await response.text()).toBe(200)
  return response.json()
}

test('API: login, isolamento entre usuários, compartilhamento por convite e validação de origem', async () => {
  const alice = await register('Alice QA')
  const bob = await register('Bruno QA')
  const outsider = await register('Outra Pessoa')
  const privateEntry = await alice.context.post('/api/entries?scope=minha', {
    data: {
      kind: 'expense',
      description: 'Despesa privada',
      category: 'Saúde',
      amount: 12345,
      date: today,
    },
  })
  expect(privateEntry.status()).toBe(201)
  const privateId = (await privateEntry.json()).id
  expect((await state(bob.context)).entries).toHaveLength(0)
  expect((await bob.context.delete(`/api/entries/${privateId}`)).status()).toBe(404)
  expect((await alice.context.post('/api/spaces', { data: { name: 'Banca QA' } })).status()).toBe(
    201,
  )
  const invitation = await alice.context.post('/api/invites', { data: {} })
  const inviteToken = (await invitation.json()).token
  expect(
    (await bob.context.post('/api/invites/accept', { data: { token: inviteToken } })).status(),
  ).toBe(200)
  expect(
    (await outsider.context.post('/api/invites/accept', { data: { token: inviteToken } })).status(),
  ).toBe(400)
  const sharedEntry = await alice.context.post('/api/entries?scope=nossa', {
    data: {
      kind: 'expense',
      description: 'Mercado compartilhado',
      category: 'Mercado',
      amount: 15000,
      date: today,
    },
  })
  expect(sharedEntry.status()).toBe(201)
  const sharedId = (await sharedEntry.json()).id
  const shared = await state(bob.context, 'nossa')
  expect(shared.entries.map((entry) => entry.description)).toEqual(['Mercado compartilhado'])
  expect(shared.members).toHaveLength(2)
  expect((await state(outsider.context, 'nossa')).entries).toHaveLength(0)
  expect((await bob.context.delete(`/api/entries/${sharedId}`)).status()).toBe(404)
  expect((await bob.context.patch(`/api/entries/${sharedId}`, { data: {} })).status()).toBe(404)
  expect(
    (
      await alice.context.patch(`/api/entries/${privateId}`, {
        data: {
          kind: 'expense',
          description: 'Despesa privada corrigida',
          category: 'Saúde',
          amount: 12000,
          date: today,
        },
      })
    ).status(),
  ).toBe(200)
  expect((await state(alice.context)).entries.map((entry) => entry.description)).toEqual([
    'Despesa privada corrigida',
  ])
  const forbidden = await alice.context.post('/api/entries', {
    headers: { Origin: 'https://untrusted.example' },
    data: {},
  })
  expect(forbidden.status()).toBe(403)
  expect(
    (
      await alice.context.post('/api/entries', {
        data: {
          kind: 'expense',
          description: 'Inválido',
          category: 'Mercado',
          amount: 1.25,
          date: today,
        },
      })
    ).status(),
  ).toBe(400)
  expect((await alice.context.post('/api/auth/logout', { data: {} })).status()).toBe(200)
  expect((await alice.context.get('/api/auth/session')).status()).toBe(401)
  expect(
    (
      await alice.context.post('/api/auth/login', { data: { email: alice.email, password } })
    ).status(),
  ).toBe(200)
  await Promise.all([alice.context.dispose(), bob.context.dispose(), outsider.context.dispose()])
})

test('API: pagamento de conta é idempotente, cartões atualizam a dívida e importação não duplica arquivo', async () => {
  const { context, email } = await register('Finanças QA')
  expect(
    (
      await context.patch('/api/settings', {
        data: {
          budget: 200000,
          debt_budget: 50000,
          monthly_income: 400000,
          opening_balance: 300000,
          strategy: 'avalanche',
        },
      })
    ).status(),
  ).toBe(200)
  const bill = await context.post('/api/bills', {
    data: { description: 'Internet QA', category: 'Moradia', amount: 10000, due_date: today },
  })
  const billId = (await bill.json()).id
  const payments = await Promise.all([
    context.post(`/api/bills/${billId}/pay`, { data: {} }),
    context.post(`/api/bills/${billId}/pay`, { data: {} }),
  ])
  expect(payments.map((response) => response.status()).sort()).toEqual([200, 409])
  expect((await state(context)).entries).toHaveLength(1)
  expect((await state(context)).summary.balance).toBe(290000)
  const card = await context.post('/api/cards', {
    data: {
      name: 'Cartão QA',
      last_four: '1234',
      credit_limit: 500000,
      debt: 100000,
      monthly_rate: 200,
      due_day: 22,
      color: '#2e7d4f',
    },
  })
  expect(card.status(), await card.text()).toBe(201)
  const cardId = (await state(context)).cards[0].id
  const requestKey = crypto.randomUUID()
  const cardPayments = await Promise.all([
    context.post(`/api/cards/${cardId}/pay`, { data: { amount: 30000, request_key: requestKey } }),
    context.post(`/api/cards/${cardId}/pay`, { data: { amount: 30000, request_key: requestKey } }),
  ])
  expect(cardPayments.map((response) => response.status())).toEqual([200, 200])
  let snapshot = await state(context)
  expect(snapshot.cards[0].debt).toBe(70000)
  expect(
    (
      await context.patch(`/api/cards/${cardId}`, {
        data: { ...snapshot.cards[0], debt: 90000, previous_debt: 100000 },
      })
    ).status(),
  ).toBe(409)
  expect(snapshot.summary.balance).toBe(260000)
  expect(snapshot.summary.spent).toBe(10000)
  expect(
    (
      await context.post(`/api/cards/${cardId}/pay`, {
        data: { amount: 70001, request_key: crypto.randomUUID() },
      })
    ).status(),
  ).toBe(400)
  const imported = [
    {
      kind: 'expense',
      description: 'Importado QA',
      category: 'Mercado',
      amount: 1550,
      date: today,
      sourceKey: 'file:row1',
    },
  ]
  const first = await context.post('/api/import', { data: { entries: imported } })
  const second = await context.post('/api/import', { data: { entries: imported } })
  expect((await first.json()).imported).toBe(1)
  expect((await second.json()).imported).toBe(0)
  const chat = await context.post('/api/messages', { data: { content: 'Como estão meus gastos?' } })
  expect(chat.status(), await chat.text()).toBe(201)
  expect((await chat.json())[1].content).toContain('115,50')
  expect((await context.get('/api/messages')).status()).toBe(200)
  snapshot = await state(context)
  const debtEntry = snapshot.entries.find((entry) => entry.category === 'Dívidas')!
  expect((await context.delete(`/api/entries/${debtEntry.id}`)).status()).toBe(409)
  const whitespacePassword = '  senha com espaços preservados  '
  expect(
    (
      await context.post('/api/password', {
        data: { currentPassword: password, password: whitespacePassword },
      })
    ).status(),
  ).toBe(200)
  expect((await context.post('/api/auth/logout', { data: {} })).status()).toBe(200)
  expect(
    (
      await context.post('/api/auth/login', { data: { email, password: whitespacePassword } })
    ).status(),
  ).toBe(200)
  await context.dispose()
})

test('navegador: cadastro, orçamento, gasto, persistência e navegação no celular', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await page.getByLabel('Seu nome').fill('Camila Teste')
  await page.getByLabel('E-mail', { exact: true }).fill(`ui-${crypto.randomUUID()}@example.test`)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Criar minha conta', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Camila/ })).toBeVisible()
  await page.getByRole('button', { name: 'Configurar minha banca' }).click()
  await page.getByLabel('Saldo inicial (R$)', { exact: true }).fill('5000,00')
  await page.getByLabel('Receita mensal prevista (R$)', { exact: true }).fill('4000,00')
  await page.getByLabel('Orçamento de gastos por mês (R$)', { exact: true }).fill('2500,00')
  await page.getByLabel('Reserva mensal para dívidas (R$)', { exact: true }).fill('500,00')
  await page.getByRole('button', { name: 'Atualizar orçamento' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Novo gasto', exact: true }).click()
  await page.getByLabel('Descrição', { exact: true }).fill('Mercado da semana QA')
  await page.getByLabel('Valor (R$)', { exact: true }).fill('150,50')
  await page.getByRole('button', { name: 'Salvar lançamento' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: /Camila/ })).toBeVisible()
  await page.locator('.sidebar').getByRole('link', { name: 'Gastos', exact: true }).click()
  await expect(page.getByText('Mercado da semana QA', { exact: true })).toBeVisible()
  await page.screenshot({ path: 'test-results/gastos-desktop.png', fullPage: true })
  await page.locator('.sidebar').getByRole('link', { name: 'Cartões', exact: true }).click()
  await page.getByRole('button', { name: 'Adicionar cartão', exact: true }).click()
  await page.getByLabel('Nome do cartão', { exact: true }).fill('Cartão de teste')
  await page.getByLabel('Saldo devedor atual (R$)', { exact: true }).fill('1000,00')
  await page.getByLabel('Limite total (R$)', { exact: true }).fill('5000,00')
  await page.getByLabel('Taxa mensal (%)', { exact: true }).fill('2,00')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Adicionar cartão', exact: true })
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Cartão de teste', { exact: true }).first()).toBeVisible()
  for (const label of ['Cartões', 'Plano de quitação', 'Projeção', 'Conversar', 'Ajustes']) {
    await page.locator('.sidebar').getByRole('link', { name: label }).click()
    await expect(page.getByRole('heading', { name: label, exact: true }).first()).toBeVisible()
  }
  await page.locator('.sidebar').getByRole('link', { name: 'Visão geral', exact: true }).click()
  await page.screenshot({ path: 'test-results/inicio-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 393, height: 852 })
  await expect(page.locator('.mobile-nav')).toBeVisible()
  await expect(page.locator('.sidebar')).toBeHidden()
  await expect
    .poll(async () => {
      const bounds = await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
        overflow: [...document.querySelectorAll('body *')]
          .filter(
            (element) =>
              element.getBoundingClientRect().right > window.innerWidth &&
              getComputedStyle(element).position !== 'fixed',
          )
          .slice(0, 12)
          .map((element) => ({
            tag: element.tagName,
            class: element.className,
            width: element.getBoundingClientRect().width,
            right: element.getBoundingClientRect().right,
          })),
      }))
      if (bounds.width > bounds.viewport) console.log(JSON.stringify(bounds))
      return bounds.width
    })
    .toBe(393)
  await page.screenshot({ path: 'test-results/inicio-mobile.png', fullPage: true })
  await page.locator('.mobile-nav').getByRole('link', { name: 'Gastos', exact: true }).click()
  await expect(page.getByText('Mercado da semana QA', { exact: true })).toBeVisible()
  await expect
    .poll(async () => {
      const bounds = await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
        overflow: [...document.querySelectorAll('body *')]
          .filter(
            (element) =>
              element.getBoundingClientRect().right > window.innerWidth &&
              getComputedStyle(element).position !== 'fixed',
          )
          .slice(0, 12)
          .map((element) => ({
            tag: element.tagName,
            class: element.className,
            width: element.getBoundingClientRect().width,
            right: element.getBoundingClientRect().right,
          })),
      }))
      if (bounds.width > bounds.viewport) console.log(JSON.stringify(bounds))
      return bounds.width
    })
    .toBe(393)
  await page.getByRole('button', { name: 'Novo gasto', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.screenshot({ path: 'test-results/novo-gasto-mobile.png', fullPage: true })
  await page.getByRole('button', { name: 'Fechar', exact: true }).click()
  expect(errors).toEqual([])
})

test('navegador: criar banca e aceitar convite com outro login', async ({ browser }) => {
  const alice = await register('Alice Convite')
  const bob = await register('Bruno Convite')
  const aliceBrowser = await browser.newContext({
    storageState: await alice.context.storageState(),
  })
  const bobBrowser = await browser.newContext({ storageState: await bob.context.storageState() })
  const alicePage = await aliceBrowser.newPage()
  await alicePage.goto(`${origin}/#/convidar`)
  await alicePage.getByRole('button', { name: 'Criar Nossa banca', exact: true }).click()
  await expect(alicePage.getByRole('button', { name: 'Gerar convite', exact: true })).toBeVisible()
  await alicePage.getByRole('button', { name: 'Gerar convite', exact: true }).click()
  const invite = alicePage.locator('.invite-link input')
  await expect(invite).toBeVisible()
  const bobPage = await bobBrowser.newPage()
  await bobPage.goto(await invite.inputValue())
  await bobPage.getByRole('button', { name: 'Aceitar convite', exact: true }).click()
  await expect(bobPage.getByRole('heading', { name: /Alice e Bruno|Bruno e Alice/ })).toBeVisible()
  await expect(
    bobPage
      .locator('.sidebar .banca-switch')
      .getByRole('button', { name: 'Nossa banca', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await Promise.all([
    aliceBrowser.close(),
    bobBrowser.close(),
    alice.context.dispose(),
    bob.context.dispose(),
  ])
})

test('PDF opcional: prévia local do extrato, sem salvar lançamentos', async ({ page }) => {
  const fixture = process.env.QUITANDA_PDF_FIXTURE
  test.skip(!fixture, 'Defina QUITANDA_PDF_FIXTURE para verificar um PDF local sem salvá-lo.')
  const account = await register('Leitura PDF QA')
  await page.context().addCookies((await account.context.storageState()).cookies)
  let imports = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/api/import')) imports++
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Importar extrato', exact: true }).click()
  await page.getByLabel('Arquivos do extrato').setInputFiles(fixture!)
  await expect(page.getByRole('button', { name: /Importar \d+ lançamento/ })).toBeEnabled({
    timeout: 30000,
  })
  expect(await page.locator('.import-preview tbody tr').count()).toBeGreaterThan(0)
  expect(imports).toBe(0)
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  expect((await state(account.context)).entries).toHaveLength(0)
  await account.context.dispose()
})
