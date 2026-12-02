import { loadEnv } from '../../src/config/env'
import { createDatabase } from '../../src/db/database'
import { createPool } from '../../src/db/createPool'
import { createLogger } from '../../src/logger/logger'
import { seedAccounts } from './seedAccounts'
import { seedFunding } from './seedFunding'

const env = loadEnv()
const logger = createLogger(env.LOG_LEVEL)
const db = createDatabase(createPool(env.DATABASE_URL, { max: env.DB_POOL_MAX }))

try {
  await seedAccounts(db)
  logger.info('Accounts seeded')
  await seedFunding(db)
  logger.info('Opening balances seeded')
} finally {
  await db.destroy()
}
