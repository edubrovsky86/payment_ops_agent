import path from 'node:path'

import { loadEnv } from '../src/config/env'
import { createDatabase } from '../src/db/database'
import { createPool } from '../src/db/create-pool'
import { runMigrations } from '../src/db/run-migrations'
import { createLogger } from '../src/logger/logger'
import { seedAccounts } from './seed/seed-accounts'
import { seedFunding } from './seed/seed-funding'

const env = loadEnv()
const logger = createLogger(env.LOG_LEVEL)

if (!env.DEMO_RESET_ALLOWED) {
  logger.error('Refusing to reset: set DEMO_RESET_ALLOWED=true to allow dropping all data')
  process.exit(1)
}

const pool = createPool(env.DATABASE_URL)
const db = createDatabase(pool)

try {
  await pool.query('DROP SCHEMA public CASCADE')
  await pool.query('CREATE SCHEMA public')
  logger.warn('Schema dropped')
  const applied = await runMigrations(pool, path.join(import.meta.dirname, 'migrations'))

  logger.info({ applied }, 'Migrations applied')
  await seedAccounts(db)
  await seedFunding(db)
  logger.info('Demo data seeded')
} finally {
  await db.destroy()
}
