import path from 'node:path'

import { loadEnv } from '../src/config/env'
import { createPool } from '../src/db/create-pool'
import { pendingMigrations, runMigrations } from '../src/db/run-migrations'
import { createLogger } from '../src/logger/logger'

/** `npm run db:migrate -- --check` applies nothing and exits non-zero while a migration is pending. */
const CHECK_FLAG = '--check'

const env = loadEnv()
const logger = createLogger(env.LOG_LEVEL)
const pool = createPool(env.DATABASE_URL, { max: env.DB_POOL_MAX })
const directory = path.join(import.meta.dirname, 'migrations')

try {
  if (process.argv.includes(CHECK_FLAG)) {
    const pending = await pendingMigrations(pool, directory)
    if (pending.length > 0) {
      logger.warn({ pending }, 'Migrations pending')
      process.exitCode = 1
    } else {
      logger.info('Schema is current')
    }
  } else {
    const applied = await runMigrations(pool, directory)
    logger.info({ applied }, 'Migrations applied')
  }
} finally {
  await pool.end()
}
