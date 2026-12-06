import { afterAll, describe, expect, it } from 'vitest'

import { TestDatabases } from './test-database'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const databases = new TestDatabases(databaseUrl)
afterAll(() => databases.dropAll())

/** What Postgres says when a value is outside the `currency_code` domain (019). */
const UNKNOWN_CURRENCY = /domain currency_code violates check constraint "currency_code_known"/

describe('currency domain (019)', () => {
  it('refuses an unknown currency in every column that holds one', async () => {
    const { db } = await databases.create()

    await expect(
      db
        .insertInto('accounts')
        .values({ id: 'acme_gbp', name: 'Acme GBP', kind: 'customer', currency: 'GBP' })
        .execute(),
    ).rejects.toThrow(UNKNOWN_CURRENCY)
    await expect(
      db
        .insertInto('ledger_entries')
        .values({ transaction_id: 'tx-1', account_id: 'acme_gmbh_eur', amount: 100n, currency: 'GBP' })
        .execute(),
    ).rejects.toThrow(UNKNOWN_CURRENCY)
    await expect(
      db
        .insertInto('payments')
        .values({
          id: 'pay-1',
          idempotency_key: 'pay-1',
          rail: 'sepa',
          status: 'created',
          amount: 100n,
          currency: 'GBP',
          debit_account_id: 'acme_gmbh_eur',
          debtor_name: 'Acme GmbH',
          debtor_account: 'DE00000000000000000099',
          creditor_name: 'Hans Becker',
          creditor_account: 'FR1420041010050500013M02606',
          remittance_text: 'Invoice 42',
        })
        .execute(),
    ).rejects.toThrow(UNKNOWN_CURRENCY)
  })

  it('still accepts the known currencies', async () => {
    const { db } = await databases.create()

    await db
      .insertInto('accounts')
      .values({ id: 'zeta_eur', name: 'Zeta EUR', kind: 'customer', currency: 'EUR' })
      .execute()
    await db
      .insertInto('accounts')
      .values({ id: 'zeta_usdc', name: 'Zeta USDC', kind: 'customer', currency: 'USDC' })
      .execute()
  })
})
