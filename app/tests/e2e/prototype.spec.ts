import { test, expect } from '@playwright/test'
import { localToday } from '../../src/lib/money'

const origin = 'http://127.0.0.1:5173'
const password = 'Uma-frase-para-design-2026!'

test('entrada: importar continua para cadastro seguro e abre a revisão do extrato', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Importar extrato/ }).click()
  await page.getByRole('button', { name: 'Continuar', exact: true }).click()
  await page.getByLabel('Seu nome').fill('Entrada visual QA')
  await page.getByLabel('E-mail', { exact: true }).fill(`entry-${crypto.randomUUID()}@example.test`)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Criar minha conta', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Importar extrato' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/gastos$/)
})

test('protótipo: telas responsivas, cartão no celular e painel de orçamento', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const api = page.context().request
  const headers = { Origin: origin }
  const registration = await api.post('/api/auth/register', {
    headers,
    data: {
      name: 'Revisão visual QA',
      email: `design-${crypto.randomUUID()}@example.test`,
      password,
    },
  })
  expect(registration.status()).toBe(201)
  const settings = {
    budget: 480000,
    debt_budget: 250000,
    opening_balance: 432050,
    monthly_income: 940000,
    strategy: 'avalanche',
  }
  expect((await api.patch('/api/settings', { headers, data: settings })).status()).toBe(200)
  for (const [name, debt, rate, color] of [
    ['Inter', 429000, 1420, '#363d34'],
    ['Nubank', 315000, 1390, '#2e7d4f'],
    ['Itaú', 150000, 490, '#a84a10'],
  ] as const) {
    expect(
      (
        await api.post('/api/cards', {
          headers,
          data: { name, debt, credit_limit: 500000, monthly_rate: rate, due_day: 22, color },
        })
      ).status(),
    ).toBe(201)
  }
  for (const [description, category, amount] of [
    ['Pão de Açúcar', 'Mercado', 31240],
    ['Coco Bambu', 'Restaurantes', 13090],
    ['Enel', 'Moradia', 24500],
  ] as const) {
    expect(
      (
        await api.post('/api/entries', {
          headers,
          data: { kind: 'expense', description, category, amount, date: localToday() },
        })
      ).status(),
    ).toBe(201)
  }
  expect(
    (
      await api.patch('/api/category-limits', {
        headers,
        data: { limits: [{ category: 'Restaurantes', amount: 10000 }] },
      })
    ).status(),
  ).toBe(200)
  await page.emulateMedia({ colorScheme: 'light' })
  const routes = [
    ['gastos', '.spending-ledger'],
    ['cartoes', '.card-selector'],
    ['plano', '.plan-destination'],
    ['projecao', '.projection-chart'],
    ['conversar', '.chat-panel'],
    ['ajustes', '.settings-appearance'],
    ['', '.overview-grid'],
  ] as const
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 393, height: 852 },
    { width: 768, height: 1024 },
  ]) {
    await page.setViewportSize(viewport)
    for (const [route, selector] of routes) {
      await page.goto(`/#/${route}`)
      await expect(page.locator(selector)).toBeVisible()
      if (route === 'conversar') {
        await expect(page.locator('.chat-messages')).toHaveAttribute('aria-busy', 'false')
      }
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBe(viewport.width)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: `.design-review/verified-${route || 'inicio'}-${viewport.width}.png`,
        fullPage: true,
      })
      if (route === 'gastos' && viewport.width === 1280) {
        const search = await page.locator('.spending-search input').boundingBox()
        const wrapper = await page.locator('.spending-search').boundingBox()
        expect(search!.height).toBeLessThanOrEqual(wrapper!.height)
        expect(search!.y).toBeGreaterThanOrEqual(wrapper!.y)
        expect(search!.y + search!.height).toBeLessThanOrEqual(wrapper!.y + wrapper!.height)
      }
      if (route === 'cartoes' && viewport.width === 393) {
        await expect(page.locator('.card-detail-panel')).toBeHidden()
        await page.locator('.card-selector > button').first().click()
        await expect(page.locator('.card-detail-panel')).toBeVisible()
        await expect(page.locator('.card-selector')).toBeHidden()
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(393)
        await page.screenshot({
          path: '.design-review/verified-cartao-detalhe-393.png',
          fullPage: true,
        })
        await page.locator('.mobile-card-back').click()
        await expect(page.locator('.card-selector')).toBeVisible()
      }
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/#/plano')
  await page.getByRole('button', { name: 'Ajustar orçamento', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Quanto dá por mês?' })).toBeVisible()
  await page.screenshot({ path: '.design-review/verified-orcamento-1280.png', fullPage: true })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.evaluate(() => {
    localStorage.setItem('quitanda-theme', 'escuro')
    location.reload()
  })
  await expect(page.locator('.plan-destination')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.screenshot({ path: '.design-review/verified-plano-dark.png', fullPage: true })
  expect(errors).toEqual([])
})
