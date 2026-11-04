import { test, expect, request, type APIRequestContext } from '@playwright/test'
import { localToday } from '../../src/lib/money'
import type { Snapshot } from '../../shared/types'
import { qaHeaders } from '../support/headers'

const origin = 'http://127.0.0.1:5173'
const today = localToday()
const month = today.slice(0, 7)

async function spendingAccount() {
  const api = await request.newContext({ baseURL: origin, extraHTTPHeaders: qaHeaders() })
  const response = await api.post('/api/auth/register', {
    data: {
      name: 'Limites QA',
      email: `spending-${crypto.randomUUID()}@example.test`,
      password: 'Gastos-de-teste-2026!',
    },
  })
  expect(response.status(), await response.text()).toBe(201)
  expect(
    (
      await api.patch(`/api/category-limits?scope=minha&month=${month}`, {
        data: {
          limits: [{ category: 'Educação', amount: 10000 }],
        },
      })
    ).status(),
  ).toBe(200)
  expect(
    (
      await api.post('/api/entries?scope=minha', {
        data: {
          kind: 'expense',
          description: 'Curso Educação QA',
          category: 'Educação',
          amount: 15000,
          date: today,
        },
      })
    ).status(),
  ).toBe(201)
  return api
}

async function snapshot(
  api: APIRequestContext,
  selectedMonth = month,
  scope = 'minha',
): Promise<Snapshot> {
  const response = await api.get(`/api/state?scope=${scope}&month=${selectedMonth}`)
  expect(response.status(), await response.text()).toBe(200)
  return response.json()
}

for (const touch of [false, true])
  test(`Gastos: editar e recategorizar Educação acima do limite (${touch ? 'toque' : 'desktop'})`, async ({
    browser,
  }) => {
    const api = await spendingAccount()
    const context = await browser.newContext({
      storageState: await api.storageState(),
      viewport: touch ? { width: 393, height: 852 } : { width: 1440, height: 1000 },
      hasTouch: touch,
      isMobile: touch,
    })
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`${origin}/#/gastos`)
    const row = page.locator('.spending-row').filter({ hasText: 'Curso Educação QA' })
    await expect(row.getByText('Estourou Educação', { exact: true })).toBeVisible()
    const actions = row.getByRole('button', { name: 'Ações de Curso Educação QA', exact: true })
    if (!touch) await row.hover()
    if (touch) await actions.tap()
    else await actions.click()
    await page.getByRole('menuitem', { name: 'Editar lançamento', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Editar lançamento' })).toBeVisible()
    await page.getByLabel('Valor (R$)', { exact: true }).fill('175,00')
    await page.getByRole('button', { name: 'Salvar lançamento', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(row.getByText(/175,00/)).toBeVisible()
    if (!touch) await row.hover()
    if (touch) await actions.tap()
    else await actions.click()
    await page.getByRole('menuitem', { name: 'Mercado', exact: true }).click()
    await expect(row.locator('.spending-meta').getByText('Mercado', { exact: true })).toBeVisible()
    await expect(row.getByText('Estourou Educação', { exact: true })).toHaveCount(0)
    await page.reload()
    await expect(row.getByText(/175,00/)).toBeVisible()
    expect((await snapshot(api)).entries[0]).toMatchObject({ category: 'Mercado', amount: 17500 })
    expect(errors).toEqual([])
    await context.close()
    await api.dispose()
  })

test('Gastos: limites persistem por mês e por banca, e zero é um limite válido', async ({
  page,
}) => {
  const api = await spendingAccount()
  await page.context().addCookies((await api.storageState()).cookies)
  await page.goto('/#/gastos')
  await page
    .getByRole('complementary', { name: 'Limites do mês' })
    .getByRole('button', { name: 'Editar', exact: true })
    .click()
  await page.getByLabel('Educação (R$)', { exact: true }).fill('0,00')
  await page.getByRole('button', { name: 'Salvar limites', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await snapshot(api)).categoryLimits).toContainEqual({ category: 'Educação', amount: 0 })
  const previous = new Date(`${month}-15T12:00:00Z`)
  previous.setUTCMonth(previous.getUTCMonth() - 1)
  const previousMonth = previous.toISOString().slice(0, 7)
  expect((await snapshot(api, previousMonth)).categoryLimits).toEqual([])
  expect(
    (await api.post('/api/spaces', { data: { name: 'Limites Compartilhados QA' } })).status(),
  ).toBe(201)
  expect((await snapshot(api, month, 'nossa')).categoryLimits).toEqual([])
  await page.reload()
  await page
    .getByRole('complementary', { name: 'Limites do mês' })
    .getByRole('button', { name: 'Editar', exact: true })
    .click()
  await expect(page.getByLabel('Educação (R$)', { exact: true })).toHaveValue('0,00')
  await page.getByLabel('Educação (R$)', { exact: true }).fill('')
  await page.getByRole('button', { name: 'Salvar limites', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await snapshot(api)).categoryLimits).toEqual([])
  await api.dispose()
})

test('Gastos: entrada da importação abre o extrato e preserva a busca ao fechar', async ({
  page,
}) => {
  const api = await spendingAccount()
  await page.context().addCookies((await api.storageState()).cookies)
  await page.goto('/#/gastos?importar=1&busca=Curso')
  await expect(page.getByRole('dialog', { name: 'Importar extrato' })).toBeVisible()
  await page.getByRole('button', { name: 'Fechar', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/gastos\?busca=Curso$/)
  await page.reload()
  await expect(page.getByLabel('Buscar lançamento', { exact: true })).toHaveValue('Curso')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await snapshot(api)).entries).toHaveLength(1)
  await api.dispose()
})

test('Gastos no celular: aceitar sugestão própria, filtrar cartão e autor, preservar ações dos demais', async ({
  browser,
}) => {
  const alice = await spendingAccount()
  const bob = await spendingAccount()
  const bobId = (await snapshot(bob)).user.id
  expect((await alice.post('/api/spaces', { data: { name: 'Sugestões QA' } })).status()).toBe(201)
  const invitation = await alice.post('/api/invites', { data: {} })
  expect(
    (
      await bob.post('/api/invites/accept', { data: { token: (await invitation.json()).token } })
    ).status(),
  ).toBe(200)
  const cardResponse = await alice.post('/api/cards?scope=nossa', {
    data: {
      name: 'Cartão sugestões QA',
      last_four: '1234',
      credit_limit: 100000,
      debt: 0,
      monthly_rate: 0,
      due_day: 10,
      color: '#2e7d4f',
    },
  })
  expect(cardResponse.status()).toBe(201)
  const cardId = (await snapshot(alice, month, 'nossa')).cards[0].id
  for (const [api, description, card_id] of [
    [alice, 'iFood próprio QA', cardId],
    [alice, 'Loja desconhecida QA', null],
    [bob, 'iFood de outra pessoa QA', null],
  ] as const) {
    expect(
      (
        await api.post('/api/entries?scope=nossa', {
          data: {
            kind: 'expense',
            description,
            card_id,
            category: 'Sem categoria',
            amount: 4890,
            date: today,
          },
        })
      ).status(),
    ).toBe(201)
  }
  const context = await browser.newContext({
    storageState: await alice.storageState(),
    viewport: { width: 393, height: 852 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  await page.goto(`${origin}/#/gastos`)
  await page.keyboard.press('Control+2')
  const suggestions = page.locator('.mobile-spending-suggestions')
  const own = suggestions.locator(':scope > div').filter({ hasText: 'iFood próprio QA' })
  const other = suggestions.locator(':scope > div').filter({ hasText: 'iFood de outra pessoa QA' })
  await expect(own.getByText('Parece Restaurantes', { exact: true })).toBeVisible()
  await expect(other).toBeVisible()
  await expect(other.getByRole('button')).toHaveCount(0)
  await expect(
    suggestions
      .locator(':scope > div')
      .filter({ hasText: 'Loja desconhecida QA' })
      .getByRole('button', { name: 'Escolher categoria' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Filtros', exact: true }).click()
  let filters = page.getByRole('dialog', { name: 'Filtros de gastos' })
  await filters.getByLabel('Cartão', { exact: true }).selectOption(cardId)
  await filters.getByRole('button', { name: 'Ver resultados' }).click()
  await expect(own).toBeVisible()
  await expect(other).toHaveCount(0)
  await page.getByRole('button', { name: 'Filtros', exact: true }).click()
  filters = page.getByRole('dialog', { name: 'Filtros de gastos' })
  await filters.getByLabel('Cartão', { exact: true }).selectOption('')
  await filters.getByLabel('De quem', { exact: true }).selectOption(bobId)
  await filters.getByRole('button', { name: 'Ver resultados' }).click()
  await expect(other).toBeVisible()
  await expect(own).toHaveCount(0)
  await page.getByRole('button', { name: 'Filtros', exact: true }).click()
  await page.getByRole('dialog').getByLabel('De quem', { exact: true }).selectOption('')
  await page.getByRole('button', { name: 'Ver resultados' }).click()
  await own.getByRole('button', { name: 'Aceitar', exact: true }).tap()
  await expect(own).toHaveCount(0)
  await expect(
    page
      .locator('.spending-row')
      .filter({ hasText: 'iFood próprio QA' })
      .getByText('Restaurantes', { exact: true }),
  ).toBeVisible()
  const entries = (await snapshot(alice, month, 'nossa')).entries
  expect(entries.find((entry) => entry.description === 'iFood próprio QA')?.category).toBe(
    'Restaurantes',
  )
  expect(entries.find((entry) => entry.description === 'iFood de outra pessoa QA')?.category).toBe(
    'Sem categoria',
  )
  await page.screenshot({ path: '.design-review/spending-mobile-qa.png', fullPage: true })
  await context.close()
  await Promise.all([alice.dispose(), bob.dispose()])
})
