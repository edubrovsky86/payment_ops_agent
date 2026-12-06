import { afterAll, describe, expect, it } from 'vitest'

import { nextStatus, PaymentTrigger } from '../../../src/payments/payment-lifecycle'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { RailName } from '../../../contract/rails/rail-types'
import { Currency } from '../../../contract/money/currency'
import { TestDatabases } from '../ledger/test-database'

import type { Database } from '../../../src/db/database'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const databases = new TestDatabases(databaseUrl)

/** The seeded customer account each rail's payments debit. */
const DEBIT_ACCOUNT = { [RailName.Sepa]: 'acme_gmbh_eur', [RailName.Stablecoin]: 'acme_gmbh_usdc' } as const

const CURRENCY = { [RailName.Sepa]: Currency.Eur, [RailName.Stablecoin]: Currency.Usdc } as const

afterAll(() => databases.dropAll())

/** Whether the code's lifecycle takes a payment on this rail from one status to the other in one step. */
function codeAllows(from: PaymentStatus, to: PaymentStatus, rail: RailName): boolean {
  return Object.values(PaymentTrigger).some((trigger) => {
    try {
      return nextStatus(from, trigger, rail) === to
    } catch {
      return false
    }
  })
}

async function insertPayment(
  db: Database,
  payment: { id: string; rail: RailName; status: PaymentStatus },
): Promise<void> {
  await db
    .insertInto('payments')
    .values({
      id: payment.id,
      idempotency_key: payment.id,
      rail: payment.rail,
      status: payment.status,
      amount: 100n,
      currency: CURRENCY[payment.rail],
      debit_account_id: DEBIT_ACCOUNT[payment.rail],
      debtor_name: 'Acme GmbH',
      debtor_account: 'DE00000000000000000099',
      creditor_name: 'Hans Becker',
      creditor_account: 'FR1420041010050500013M02606',
      remittance_text: 'Invoice 42',
    })
    .execute()
}

describe('payment status trigger (020)', () => {
  it('allows exactly the status changes the code lifecycle allows, on both rails', async () => {
    const { db } = await databases.create()
    const statuses = Object.values(PaymentStatus)
    const disagreements: string[] = []

    for (const rail of Object.values(RailName)) {
      for (const from of statuses) {
        for (const to of statuses) {
          if (from === to) continue
          const id = `pay-${rail}-${from}-${to}`

          await insertPayment(db, { id, rail, status: from })
          const databaseAllows = await db
            .updateTable('payments')
            .set({ status: to })
            .where('id', '=', id)
            .execute()
            .then(
              () => true,
              (error: unknown) => {
                if (error instanceof Error && /cannot go from/.test(error.message)) return false
                throw error
              },
            )

          if (databaseAllows !== codeAllows(from, to, rail)) {
            disagreements.push(`${rail} ${from} -> ${to}: database ${databaseAllows ? 'allows' : 'refuses'}`)
          }
        }
      }
    }

    expect(disagreements).toStrictEqual([])
  })

  it('lets an update that keeps the status through', async () => {
    const { db } = await databases.create()

    await insertPayment(db, { id: 'pay-1', rail: RailName.Sepa, status: PaymentStatus.Settled })

    await db.updateTable('payments').set({ status: PaymentStatus.Settled }).where('id', '=', 'pay-1').execute()
    await db
      .updateTable('payments')
      .set({ case_opened_at: new Date(0) })
      .where('id', '=', 'pay-1')
      .execute()
  })

  it('refuses moving a settled payment back to created', async () => {
    const { db } = await databases.create()

    await insertPayment(db, { id: 'pay-1', rail: RailName.Sepa, status: PaymentStatus.Settled })

    await expect(
      db.updateTable('payments').set({ status: PaymentStatus.Created }).where('id', '=', 'pay-1').execute(),
    ).rejects.toThrow(/Payment pay-1 cannot go from settled to created/)
  })
})
