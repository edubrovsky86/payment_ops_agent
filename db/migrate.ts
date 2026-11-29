import path from 'node:path'

import { loadEnv } from '../src/config/env'
import { createPool, runMigrations } from '../src/db'
import { createLogger } from '../src/logger'

const env = loadEnv()
const logger = createLogger(env.LOG_LEVEL)
const pool = createPool(env.DATABASE_URL)

try {
  const applied = await runMigrations(pool, path.join(import.meta.dirname, 'migrations'))
  logger.info({ applied }, 'Migrations applied')
} finally {
  await pool.end()
}
