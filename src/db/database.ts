import { Kysely, PostgresDialect } from 'kysely'

import type pg from 'pg'
import type { DB } from './schema'

/** Typed database client. */
export type Database = Kysely<DB>

/** Wraps a pool in the Kysely client. Closing the client closes the pool. */
export function createDatabase(pool: pg.Pool): Database {
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) })
}
