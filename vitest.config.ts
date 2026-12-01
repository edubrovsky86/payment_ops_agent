import { defineConfig } from 'vitest/config'
import { localEnvValue } from './scripts/localEnv'

// Integration tests take DATABASE_URL from the shell, else from .env.local or .env.
process.env['DATABASE_URL'] ??= localEnvValue('DATABASE_URL')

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
        'src/evals/runner/evalsMain.ts',
      ],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
})
