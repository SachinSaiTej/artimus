import { defineConfig, devices } from '@playwright/test'

/**
 * E2E smoke suite — runs against the PRODUCTION build (`vite preview`), so it
 * exercises what the public demo serves. Build first: `npm run build`.
 * Each test gets a fresh browser context → empty IndexedDB → isolated.
 */
const PORT = 4173
const BASE_URL = `http://127.0.0.1:${PORT}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: BASE_URL,
    // Tests answer for the server themselves, whether or not one is running here.
    env: { ARTIMUS_API_URL: 'http://127.0.0.1:1' },
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
})
