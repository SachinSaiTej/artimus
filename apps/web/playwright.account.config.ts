import { defineConfig, devices } from '@playwright/test'

/**
 * The app together with the real server and database (services/api). Needs `docker compose up -d db`
 * and `uv sync` in services/api. Build first: `npm run build`. Run: `npm run e2e:account`.
 */
const [APP, API, PROVIDER] = [4174, 4175, 4176]
const app = `http://127.0.0.1:${APP}`

export default defineConfig({
  testDir: './e2e-account',
  // The next person to sign in is a setting of the one provider.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, baseURL: app, trace: 'retain-on-failure' },
  metadata: { provider: `http://127.0.0.1:${PROVIDER}` },
  webServer: [
    { command: `.venv/bin/python -m tests.serve ${API} ${PROVIDER} ${app}`, cwd: '../../services/api', url: `http://127.0.0.1:${API}/api/health`, gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 } },
    { command: `npx vite preview --host 127.0.0.1 --port ${APP} --strictPort`, url: app, env: { ARTIMUS_API_URL: `http://127.0.0.1:${API}` } },
  ],
})
