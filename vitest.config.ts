import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig, type TestProjectInlineConfiguration } from 'vitest/config'
import { readLocalEnv } from './scripts/local-env'

// Integration tests take DATABASE_URL from the shell, else from .env.local or .env. Assign only a real value:
// process.env turns undefined into the string "undefined".
const localDatabaseUrl = readLocalEnv(import.meta.dirname)['DATABASE_URL']
if (process.env['DATABASE_URL'] === undefined && localDatabaseUrl !== undefined) {
  process.env['DATABASE_URL'] = localDatabaseUrl
}

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: [
            'src/**/__tests__/**/*.test.ts',
            'contract/**/__tests__/**/*.test.ts',
            'app/**/__tests__/**/*.test.ts',
            'scripts/**/__tests__/**/*.test.ts',
          ],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
          testTimeout: 30_000,
          fileParallelism: false,
        },
      },
      // Every story in app/ runs as a render test in headless Chromium, with its play function and an axe scan, once
      // in each colour scheme, so the contrast of both sets of tokens is checked.
      storiesProject('stories', 'light'),
      storiesProject('stories-dark', 'dark'),
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'contract/**/*.ts'],
      exclude: [
        'src/**/__tests__/**',
        'contract/**/__tests__/**',
        'src/db/*.ts',
        'src/testing/mocks/**',
        'src/**/*.repository.ts',
        // Split out of a repository: its SQL and row mapping, covered by tests/integration like the repository.
        'src/ledger/ledger-repository/**',
        'src/payments/store/postgres-payment-transaction.ts',
        'src/payments/store/payment-row.ts',
        'src/server/server-main.ts',
        'src/case-processor/case-processor-main.ts',
        'src/case-processor/case-queue.ts',
        // The gateway's lock-read-write orchestration: no rules of their own, covered by tests/integration/gateway.
        'src/gateway/proposals/gateway.service.ts',
        'src/gateway/proposals/decisions/proposal-decisions.ts',
        'src/gateway/proposals/submission/proposal-submission.ts',
        'src/gateway/reversals/reversal-desk.service.ts',
        'src/evals/evals-main.ts',
      ],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
})

/**
 * The project that runs every story in one colour scheme. Stories that set their own scheme keep it.
 * @param name - the project name
 * @param colorScheme - the scheme stories start in (read by `.storybook/preview.tsx`)
 * @returns the project config
 */
function storiesProject(name: string, colorScheme: 'light' | 'dark'): TestProjectInlineConfiguration {
  return {
    plugins: [storybookTest({ configDir: '.storybook', storybookScript: 'npm run storybook -- --no-open' })],
    define: { 'import.meta.env.STORYBOOK_COLOR_SCHEME': JSON.stringify(colorScheme) },
    // Pre-bundled up front: if Vite discovers React mid-run it reloads and loads a second copy, failing the stories.
    optimizeDeps: { include: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'] },
    test: {
      name,
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: 'chromium' }],
      },
    },
  }
}
