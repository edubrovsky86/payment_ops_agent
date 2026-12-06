import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

import type pg from 'pg'

const MIGRATION_LOCK_KEY = 7_420_001
const CREATE_MIGRATIONS_TABLE =
  'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())'

async function migrationFiles(directory: string): Promise<string[]> {
  return (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort()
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

/**
 * Applies the `.sql` files in `directory` in name order, once each, each in its own transaction.
 * @returns the names of the migrations applied by this call
 */
export async function runMigrations(pool: pg.Pool, directory: string): Promise<string[]> {
  const files = await migrationFiles(directory)
  const applied: string[] = []

  for (const name of files) {
    if (await applyMigration(pool, directory, name)) applied.push(name)
  }

  return applied
}

/**
 * Lists the `.sql` files in `directory` that have not been applied, in name order. Reads only: a deploy uses it to
 * wait until the migration job has run (`npm run db:migrate -- --check`).
 * @returns the pending names, empty when the schema is current
 */
export async function pendingMigrations(pool: pg.Pool, directory: string): Promise<string[]> {
  const files = await migrationFiles(directory)
  const table = await pool.query<{ exists: boolean }>("SELECT to_regclass('schema_migrations') IS NOT NULL AS exists")
  if (!table.rows[0]?.exists) return files

  const done = await pool.query<{ name: string }>('SELECT name FROM schema_migrations')
  const applied = new Set(done.rows.map((row) => row.name))

  return files.filter((name) => !applied.has(name))
}
