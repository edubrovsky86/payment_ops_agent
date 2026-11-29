import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

import pg from 'pg'
import { Kysely, PostgresDialect } from 'kysely'

import type { Transaction } from 'kysely'
import type { DB } from './schema'

const PG_TYPE_INT8 = 20
const PG_TYPE_NUMERIC = 1700
const MIGRATION_LOCK_KEY = 7_420_001
const CREATE_MIGRATIONS_TABLE =
  'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())'
const POOL_MAX = 10
const STATEMENT_TIMEOUT_MS = 10_000
const CONNECTION_TIMEOUT_MS = 5_000

/** Typed database client. */
export type Database = Kysely<DB>

/** Parses `int8` and `numeric` columns to `bigint` (a fractional `numeric` value, such as an AVG, throws), so money sums never pass through a JS number. */
const bigintTypes: pg.CustomTypesConfig = {
  getTypeParser: (oid: number): ((value: string) => unknown) =>
    oid === PG_TYPE_INT8 || oid === PG_TYPE_NUMERIC ? parseBigInt : defaultParser(oid),
}

function defaultParser(oid: number): (value: string) => unknown {
  const parser: (value: string) => unknown = pg.types.getTypeParser(oid) as (value: string) => unknown
  return parser
}

function parseBigInt(value: string): bigint {
  return BigInt(value)
}

/** Creates the one connection pool of a process, with a size cap and a per-query timeout. */
export function createPool(databaseUrl: string): pg.Pool {
  return new pg.Pool({
    connectionString: databaseUrl,
    max: POOL_MAX,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    types: bigintTypes,
  })
}

/** Wraps a pool in the Kysely client. Closing the client closes the pool. */
export function createDatabase(pool: pg.Pool): Database {
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) })
}

/** Runs `work` in one database transaction: commits when it resolves, rolls back when it throws. */
export async function withTransaction<T>(db: Database, work: (trx: Transaction<DB>) => Promise<T>): Promise<T> {
  return db.transaction().execute(work)
}

/**
 * Applies the `.sql` files in `directory` in name order, once each, each in its own transaction.
 * @returns the names of the migrations applied by this call
 */
export async function runMigrations(pool: pg.Pool, directory: string): Promise<string[]> {
  const files = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort()
  const applied: string[] = []
  for (const name of files) {
    if (await applyMigration(pool, directory, name)) applied.push(name)
  }
  return applied
}

async function applyMigration(pool: pg.Pool, directory: string, name: string): Promise<boolean> {
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY])
    await client.query('SET statement_timeout = 0')
    await client.query(CREATE_MIGRATIONS_TABLE)
    const done = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name])
    if (done.rowCount) return false
    const sql = await readFile(path.join(directory, name), 'utf8')
    await client.query('BEGIN')
    try {
      await client.query(sql)
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name])
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    }
    return true
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]).catch(() => undefined)
    client.release()
  }
}
