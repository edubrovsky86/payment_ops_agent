import { defineConfig } from '@playwright/test'
import { readLocalEnv } from './scripts/localEnv'
import { e2eDatabaseUrl } from './tests/e2e/e2eDatabase'

/*
 * The demo path runs against a real web process and a real case processor process, both on their own database
 * (`tests/e2e/e2eDatabase.ts`) on the server `DATABASE_URL` points to: the test creates payments, cases and ledger
 * entries, which would fill a development database's open-case budget. `npm run test:e2e` recreates that database,
 * builds the UI, migrates and seeds, then starts both processes.
 */
/** Its own port, so a development server on 3000 is never mistaken for the one under test. */
const E2E_PORT = 3107
const BASE_URL = `http://localhost:${E2E_PORT}`
const STARTUP_TIMEOUT_MS = 180_000
const TEST_TIMEOUT_MS = 120_000
const SESSION_SECRET_FOR_TESTS = 'e2e-session-secret-of-at-least-32-characters'

const databaseUrl = process.env['DATABASE_URL'] ?? readLocalEnv(import.meta.dirname)['DATABASE_URL']
if (!databaseUrl) throw new Error('Set DATABASE_URL to a Postgres database to run the e2e test')

const processEnv = {
  DATABASE_URL: e2eDatabaseUrl(databaseUrl),
  PORT: String(E2E_PORT),
  SESSION_SECRET: process.env['SESSION_SECRET'] ?? SESSION_SECRET_FOR_TESTS,
  // Without a key the agent route escalates its cases ('agent not configured'), so the test never spends tokens.
  ANTHROPIC_API_KEY: '',
  LOG_LEVEL: 'warn',
}

export default defineConfig({
  testDir: './tests/e2e',
  timeout: TEST_TIMEOUT_MS,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: BASE_URL, trace: 'retain-on-failure' },
  webServer: [
    {
      command:
        'npx tsx tests/e2e/resetE2eDatabase.ts && npm run build && node dist/db/migrate.js && node dist/db/seed/seedDatabase.js && npm start',
      url: `${BASE_URL}/api/health`,
      timeout: STARTUP_TIMEOUT_MS,
      reuseExistingServer: false,
      env: { ...processEnv, E2E_ADMIN_DATABASE_URL: databaseUrl },
    },
    {
      command: 'npm run case-processor',
      wait: { stdout: /Case processor started/ },
      env: { ...processEnv, LOG_LEVEL: 'info' },
    },
  ],
})
