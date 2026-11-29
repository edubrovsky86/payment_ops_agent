import type { Transaction } from 'kysely'

import type { Database } from './database'
import type { DB } from './schema'

/** Runs `work` in one database transaction: commits when it resolves, rolls back when it throws. */
export async function withTransaction<T>(db: Database, work: (trx: Transaction<DB>) => Promise<T>): Promise<T> {
  return db.transaction().execute(work)
}
