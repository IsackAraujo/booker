import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  // O servidor de desenvolvimento compila cada página na primeira visita; com os specs em paralelo isso passa de 5s.
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:3100',
    trace: 'on-first-retry',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
  webServer: {
    command: 'npm run dev -- --port 3100',
    url: 'http://localhost:3100',
    reuseExistingServer: !process.env.CI,
    env: {
      DATABASE_URL: '',
      PGLITE_DIR: 'memory://',
      MESSAGE_SENDER: 'fake',
      TELEGRAM_BOT_USERNAME: 'biblioteca_e2e_bot',
      DEV_SESSION_ROLE: 'bibliotecaria',
      E2E_FIXTURES: '1',
    },
    timeout: 120_000,
  },
})
