import { mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPool, runMigrations } from '../../../src/db'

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

  it('applies each migration once', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'migrations-'))

    await writeFile(path.join(dir, '900_probe.sql'), 'CREATE TABLE migration_probe (id int)')

    const first = await runMigrations(pool, dir)
    const second = await runMigrations(pool, dir)

    expect({ first, second }).toStrictEqual({ first: ['900_probe.sql'], second: [] })
  })
})
