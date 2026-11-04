import { defineConfig } from '@playwright/test'
import { qaHeaders } from './tests/support/headers'
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  expect: { timeout: 10000 },
  reporter: 'list',
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:5173/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
  use: {
    extraHTTPHeaders: { 'CF-Connecting-IP': qaHeaders()['CF-Connecting-IP'] },
    baseURL: 'http://127.0.0.1:5173',
    channel: 'msedge',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
})
