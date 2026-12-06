import path from 'node:path'
import { randomUUID } from 'node:crypto'

import { sql } from 'kysely'

import { createDatabase } from '../../../src/db/database'
import { createPool } from '../../../src/db/create-pool'
import { runMigrations } from '../../../src/db/run-migrations'
import { seedAccounts } from '../../../db/seed/seed-accounts'

import type { Database } from '../../../src/db/database'

/** A throwaway database with every migration applied and the seed accounts created. */
export interface TestDatabase {
  readonly db: Database
}

const MIGRATIONS_DIR = path.join(import.meta.dirname, '../../../db/migrations')
/**
 * A file keeps every database it creates open until it ends, often one per test. With pg's 10 s idle timeout their
 * connections pile up past the server's limit (100 by default) and a run fails with "too many clients" now and then;
 * closing idle connections quickly keeps the total near what the running test uses.
 */
const IDLE_TIMEOUT_MS = 200

/** Creates and drops throwaway databases on the server `DATABASE_URL` points to, so each test starts with an empty ledger. */
export class TestDatabases {
  constructor(private readonly _baseUrl: string) {}

  /** Creates a fresh migrated and seeded database. */
  public async create(): Promise<TestDatabase> {
    const name = `ledger_test_${randomUUID().replaceAll('-', '')}`

    await sql`CREATE DATABASE ${sql.id(name)}`.execute(this._admin())
    const url = new URL(this._baseUrl)

    url.pathname = `/${name}`
    const pool = createPool(url.toString(), { idleTimeoutMillis: IDLE_TIMEOUT_MS })

    await runMigrations(pool, MIGRATIONS_DIR)
    const db = createDatabase(pool)

    await seedAccounts(db)
    this._created.push({ name, db })

    return { db }
  }

  /** Closes and drops every database created so far. */
  public async dropAll(): Promise<void> {
    const admin = this._admin()

    for (const created of this._created) {
      await created.db.destroy()
      await sql`DROP DATABASE IF EXISTS ${sql.id(created.name)} WITH (FORCE)`.execute(admin)
    }

    this._created.length = 0
    await admin.destroy()
    this._adminDb = undefined
  }

  private _admin(): Database {
    this._adminDb ??= createDatabase(createPool(this._baseUrl))
    return this._adminDb
  }

  private _adminDb: Database | undefined
  private readonly _created: { name: string; db: Database }[] = []
}
