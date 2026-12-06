import { defineConfig, devices } from '@playwright/test'

const apiPort = process.env.ATLAS_E2E_API_PORT || '18787'
const webPort = process.env.ATLAS_E2E_WEB_PORT || '15173'
const origin = 'http://127.0.0.1:' + webPort
const preview = process.env.ATLAS_E2E_PREVIEW === '1'
const reuseExistingServer = process.env.ATLAS_E2E_REUSE_SERVERS === '1'
const serverEnv = { API_PORT: apiPort, APP_ORIGIN: origin, ATLAS_E2E_PREVIEW: preview ? '1' : '0' }

const browserPath = process.env.PLAYWRIGHT_BROWSER_PATH
const chromiumUse = browserPath
  ? { ...devices['Desktop Chrome'], launchOptions: { executablePath: browserPath } }
  : { ...devices['Desktop Chrome'] }

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  reporter: 'line',
  use: {
    baseURL: origin,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: chromiumUse }],
  webServer: [
    { command: 'node tests/e2e-server.mjs', url: 'http://127.0.0.1:' + apiPort + '/api/health', env: serverEnv, reuseExistingServer, timeout: 30_000 },
    { command: 'node node_modules/vite/bin/vite.js ' + (preview ? 'preview' : 'dev') + ' --host 127.0.0.1 --strictPort --port ' + webPort, url: origin, env: serverEnv, reuseExistingServer, timeout: 30_000 },
  ],
})
