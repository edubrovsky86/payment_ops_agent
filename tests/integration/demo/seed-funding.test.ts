import { afterAll, describe, expect, it } from 'vitest'

import { seedFunding } from '../../../db/seed/seed-funding'
import { LedgerRepository } from '../../../src/ledger/ledger-repository/ledger.repository'
import { accountIdSchema } from '../../../contract/ids/entity-ids.types'
import { TestDatabases } from '../ledger/test-database'

const databases = new TestDatabases(process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app')
afterAll(() => databases.dropAll())

describe('seedFunding', () => {
  describe('when run twice', () => {
    it('funds each customer once from the funding account of its currency and keeps the ledger sum at zero', async () => {
      const { db } = await databases.create()
      const ledger = new LedgerRepository(db)

      await seedFunding(db)
      await seedFunding(db)

      const balance = async (name: string): Promise<bigint> =>
        (await ledger.getBalance(accountIdSchema.parse(name))).amount

      const total = await db
        .selectFrom('ledger_entries')
        .select((eb) => eb.fn.sum<string>('amount').as('total'))
        .executeTakeFirstOrThrow()

      expect(await balance('acme_gmbh_eur')).toBe(1_000_000_000n)
      expect(await balance('delta_labs_usdc')).toBe(10_000_000_000_000n)
      expect(await balance('funding_sepa')).toBe(-3_000_000_000n)
      expect(await balance('funding_stable')).toBe(-20_000_000_000_000n)
      expect(BigInt(total.total)).toBe(0n)
    })
  })
})
