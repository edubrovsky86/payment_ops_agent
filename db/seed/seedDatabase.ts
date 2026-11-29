import { loadEnv } from '../../src/config/env'
import { createDatabase, createPool } from '../../src/db'
import { createLogger } from '../../src/logger'
import { seedAccounts } from './seedAccounts'

const env = loadEnv()
const logger = createLogger(env.LOG_LEVEL)
const db = createDatabase(createPool(env.DATABASE_URL))

try {
  await seedAccounts(db)
  logger.info('Accounts seeded')
} finally {
  await db.destroy()
}
