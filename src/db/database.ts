import { Kysely, PostgresDialect, sql } from 'kysely'

import type pg from 'pg'
import type { DB } from './schema'

/** Typed database client. */
export type Database = Kysely<DB>

/** Wraps a pool in the Kysely client. Closing the client closes the pool. */
export function createDatabase(pool: pg.Pool): Database {
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) })
}

/** Runs `SELECT 1`, bounded by the pool's connection and statement timeouts. Throws when the database cannot answer. */
export async function pingDatabase(db: Database): Promise<void> {
  await sql`SELECT 1`.execute(db)
}
