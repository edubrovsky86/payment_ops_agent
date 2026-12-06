import { mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createDatabase, pingDatabase } from '../../../src/db/database'
import { createPool } from '../../../src/db/create-pool'
import { pendingMigrations, runMigrations } from '../../../src/db/run-migrations'

import type pg from 'pg'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'

describe('database', () => {
  let pool: pg.Pool

  beforeAll(() => {
    pool = createPool(databaseUrl)
  })

  afterAll(async () => {
    await pool.query('DROP TABLE IF EXISTS migration_probe')
    await pool.query("DELETE FROM schema_migrations WHERE name = '900_probe.sql'")
    await pool.end()
  })

  it('returns SUM over bigint and numeric as BigInt', async () => {
    const result = await pool.query<{ total: bigint; exact: bigint }>(
      'SELECT SUM(v)::bigint AS total, SUM(v)::numeric(78,0) AS exact FROM (VALUES (9007199254740993::bigint), (1::bigint)) t(v)',
    )

    expect(result.rows[0]).toStrictEqual({ total: 9007199254740994n, exact: 9007199254740994n })
  })

  it('pings a reachable database and rejects for an unreachable one', async () => {
    const reachable = createDatabase(createPool(databaseUrl))
    const unreachable = createDatabase(createPool('postgres://app:app@127.0.0.1:1/app'))

    await expect(pingDatabase(reachable)).resolves.toBeUndefined()
    await expect(pingDatabase(unreachable)).rejects.toThrow()
    await Promise.all([reachable.destroy(), unreachable.destroy()])
  })

  it('applies each migration once', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'migrations-'))

    await writeFile(path.join(dir, '900_probe.sql'), 'CREATE TABLE migration_probe (id int)')

    const first = await runMigrations(pool, dir)
    const second = await runMigrations(pool, dir)

    expect({ first, second }).toStrictEqual({ first: ['900_probe.sql'], second: [] })
  })

  it('lists pending migrations without applying them', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'migrations-'))

    await writeFile(path.join(dir, '900_probe.sql'), 'CREATE TABLE migration_probe (id int)')
    await writeFile(path.join(dir, '901_probe.sql'), 'CREATE TABLE migration_probe_2 (id int)')
    await runMigrations(pool, dir)
    await pool.query("DELETE FROM schema_migrations WHERE name = '901_probe.sql'")
    await pool.query('DROP TABLE migration_probe_2')

    const pending = await pendingMigrations(pool, dir)
    const tableAfterCheck = await pool.query("SELECT to_regclass('migration_probe_2') AS t")

    expect({ pending, tableAfterCheck: tableAfterCheck.rows[0] }).toStrictEqual({
      pending: ['901_probe.sql'],
      tableAfterCheck: { t: null },
    })
  })
})
