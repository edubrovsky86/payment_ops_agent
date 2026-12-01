import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { readLocalEnv } from './scripts/localEnv'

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
      // Every story in app/ runs as a render test in headless Chromium, with its play function and an axe scan.
      {
        plugins: [storybookTest({ configDir: '.storybook', storybookScript: 'npm run storybook -- --no-open' })],
        // Pre-bundled up front: if Vite discovers React mid-run it reloads and loads a second copy, failing the stories.
        optimizeDeps: { include: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'] },
        test: {
          name: 'stories',
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'contract/**/*.ts'],
      exclude: [
        'src/**/__tests__/**',
        'contract/**/__tests__/**',
        'src/db/*.ts',
        'src/testing/mocks/**',
        'src/**/*Repository.ts',
        'src/server/serverMain.ts',
        'src/case-processor/caseProcessorMain.ts',
        'src/case-processor/caseQueue.ts',
        // The gateway's lock-read-write orchestration: no rules of their own, covered by tests/integration/gateway.
        'src/gateway/gatewayService.ts',
        'src/gateway/proposalDecisions.ts',
        'src/gateway/proposalSubmission.ts',
        'src/evals/runner/evalsMain.ts',
      ],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
})
