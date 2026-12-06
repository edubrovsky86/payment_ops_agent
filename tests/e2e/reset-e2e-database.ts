/**
 * Drops and recreates the e2e database before the web process migrates and seeds it (`playwright.config.ts`).
 * It connects to the database in `E2E_ADMIN_DATABASE_URL`, the development database, to issue the DDL.
 */
import { sql } from 'kysely'

import { createDatabase } from '../../src/db/database'
import { createPool } from '../../src/db/create-pool'
import { E2E_DATABASE_NAME } from './e2e-database'

const adminUrl = process.env['E2E_ADMIN_DATABASE_URL']
if (!adminUrl) throw new Error('E2E_ADMIN_DATABASE_URL is not set: run this through `npm run test:e2e`')

const admin = createDatabase(createPool(adminUrl))

try {
  await sql`DROP DATABASE IF EXISTS ${sql.id(E2E_DATABASE_NAME)} WITH (FORCE)`.execute(admin)
  await sql`CREATE DATABASE ${sql.id(E2E_DATABASE_NAME)}`.execute(admin)
} finally {
  await admin.destroy()
}
