import { test, expect, type Page } from '@playwright/test'

const password = 'Uma-frase-para-bancos-2026!'

async function register(page: Page) {
  const response = await page.context().request.post('/api/auth/register', {
    headers: { Origin: 'http://127.0.0.1:5173' },
    data: {
      name: 'Conexões bancárias QA',
      email: `bank-ui-${crypto.randomUUID()}@example.test`,
      password,
    },
  })
  expect(response.status()).toBe(201)
}

test('banco: cadastro seguro mantém a intenção e mostra configuração pendente sem abrir provedor', async ({
  page,
}) => {
  let tokens = 0
  await page.route('**/api/banking/status', (route) =>
    route.fulfill({ json: { provider: 'pluggy', configured: false, sandbox: false } }),
  )
  await page.route('**/api/banking/connections', (route) =>
    route.fulfill({ json: { connections: [] } }),
  )
  await page.route('**/api/banking/connect-token', (route) => {
    tokens++
    return route.fulfill({ status: 503, json: { error: 'Integração não configurada.' } })
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Conectar banco', exact: true }).click()
  await page.getByRole('button', { name: 'Continuar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Vamos conhecer você' })).toBeVisible()
  await page.getByLabel('Seu nome').fill('Banco entrada QA')
  await page
    .getByLabel('E-mail', { exact: true })
    .fill(`bank-entry-${crypto.randomUUID()}@example.test`)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Criar minha conta', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'Conectar banco', exact: true })
  await expect(modal).toBeVisible()
  await expect(modal).toContainText('precisa ser configurada')
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(tokens).toBe(0)
  await modal.getByRole('button', { name: 'Importar extrato', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Importar extrato' })).toBeVisible()
  await expect(page).toHaveURL(/#\/ajustes$/)
})

test('banco: consentimento precede o token e uma falha permite tentar novamente', async ({
  page,
}) => {
  await register(page)
  let tokens = 0
  await page.route('**/api/banking/status', (route) =>
    route.fulfill({ json: { provider: 'pluggy', configured: true, sandbox: true } }),
  )
  await page.route('**/api/banking/connections', (route) =>
    route.fulfill({ json: { connections: [] } }),
  )
  await page.route('**/api/banking/connect-token', (route) => {
    tokens++
    return route.fulfill({
      status: 503,
      json: { error: 'Provedor indisponível. Tente novamente.' },
    })
  })
  await page.goto('/#/ajustes', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Conectar banco', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'Conectar banco', exact: true })
  await expect(modal).toContainText('Ambiente de testes')
  await expect(modal).toContainText('não recebe sua senha bancária')
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(tokens).toBe(0)
  await modal.getByRole('button', { name: 'Continuar com a Pluggy' }).click()
  await expect(modal.getByRole('alert')).toHaveText('Provedor indisponível. Tente novamente.')
  await expect(modal.getByRole('button', { name: 'Continuar com a Pluggy' })).toBeEnabled()
  expect(tokens).toBe(1)
})

test('banco: desconexão exige confirmação e explica a preservação do histórico', async ({
  page,
}) => {
  await register(page)
  let connected = true
  let deletions = 0
  await page.route('**/api/banking/status', (route) =>
    route.fulfill({ json: { provider: 'pluggy', configured: true, sandbox: true } }),
  )
  await page.route('**/api/banking/connections', (route) =>
    route.fulfill({
      json: {
        connections: connected
          ? [
              {
                id: 'qa-connection',
                connector_name: 'Banco de teste',
                status: 'LOGIN_ERROR',
                last_synced_at: null,
                accounts: [
                  {
                    id: 'qa-account',
                    name: 'Conta de teste',
                    type: 'BANK',
                    currency: 'BRL',
                    balance: 0,
                    number_masked: '••1234',
                    space_id: null,
                  },
                ],
              },
            ]
          : [],
      },
    }),
  )
  await page.route('**/api/banking/connections/qa-connection', (route) => {
    expect(route.request().method()).toBe('DELETE')
    deletions++
    connected = false
    return route.fulfill({ json: { ok: true } })
  })
  await page.goto('/#/ajustes', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText('Reconecte seu banco', { exact: true })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Conta de teste' })).toBeVisible()
  await page.getByRole('button', { name: 'Desconectar', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'Desconectar Banco de teste?' })
  await expect(modal).toContainText('já importados serão mantidos')
  expect(deletions).toBe(0)
  await modal.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByText('Banco de teste', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Desconectar', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Desconectar banco', exact: true })
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Nenhum banco conectado.', { exact: false })).toBeVisible()
  expect(deletions).toBe(1)
})

test('banco: conexão em andamento consulta o cache do provedor e encerra a consulta ao concluir', async ({
  page,
}) => {
  await register(page)
  let status = 'UPDATING'
  let syncs = 0
  await page.clock.install()
  await page.route('**/api/banking/status', (route) =>
    route.fulfill({ json: { provider: 'pluggy', configured: true, sandbox: true } }),
  )
  await page.route('**/api/banking/connections', (route) =>
    route.fulfill({
      json: {
        connections: [
          {
            id: 'qa-pending',
            connector_name: 'Banco em atualização',
            status,
            last_synced_at: null,
            accounts: [],
          },
        ],
      },
    }),
  )
  await page.route('**/api/banking/connections/qa-pending/sync', (route) => {
    expect(route.request().method()).toBe('POST')
    syncs++
    status = 'UPDATED'
    return route.fulfill({ json: { imported: 0, updated: 0, status } })
  })
  await page.goto('/#/ajustes', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText('Sincronizando', { exact: true })).toBeVisible()
  expect(syncs).toBe(0)
  await page.clock.fastForward(20_100)
  await expect(page.getByText('Conectado', { exact: true })).toBeVisible()
  expect(syncs).toBe(1)
  await page.clock.fastForward(40_000)
  expect(syncs).toBe(1)
})
