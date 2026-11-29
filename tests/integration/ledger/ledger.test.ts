import fc from 'fast-check'
import { sql } from 'kysely'
import { afterAll, describe, expect, it } from 'vitest'

import { ConflictError } from '../../../src/errors'
import { LedgerRepository } from '../../../src/ledger/ledger-repository'
import { describeLedgerContract } from '../../../src/testing/mocks/contracts'
import { LedgerReason } from '../../../src/types/constants'
import { accountIdSchema } from '../../../src/types/ids'
import { Currency, toMinorUnits } from '../../../src/types/money'
import { TestDatabases } from './test-database'

import type { Database } from '../../../src/db'
import type { LedgerEntry } from '../../../src/ledger/types'
import type { AccountId } from '../../../src/types/ids'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const EUR_SOURCE = accountIdSchema.parse('acme_gmbh_eur')
const EUR_TARGET = accountIdSchema.parse('bluebird_sas_eur')
const EUR_THIRD = accountIdSchema.parse('cobalt_bv_eur')
const USDC = accountIdSchema.parse('acme_gmbh_usdc')
const PARALLEL_POSTINGS = 25
const PROPERTY_RUNS = 25
const MAX_LEG_MINOR_UNITS = 1_000_000_000_000n
const COMMIT_REJECTION =
  /integrity_constraint_violation|at least two entries|sum to zero|mixes currencies|another currency/

const databases = new TestDatabases(databaseUrl)
afterAll(() => databases.dropAll())

async function newLedger(): Promise<{ db: Database; ledger: LedgerRepository }> {
  const { db } = await databases.create()
  return { db, ledger: new LedgerRepository(db) }
}

function entry(accountId: AccountId, amount: bigint, currency: Currency = Currency.Eur): LedgerEntry {
  return { accountId, amount: toMinorUnits(amount), currency }
}

function transfer(amount: bigint): LedgerEntry[] {
  return [entry(EUR_SOURCE, -amount), entry(EUR_TARGET, amount)]
}

describeLedgerContract('postgres', async () => {
  const { ledger } = await newLedger()
  return { writer: ledger, reader: ledger, eurSource: EUR_SOURCE, eurTarget: EUR_TARGET, usdc: USDC }
})

describe('ledger database rules', () => {
  describe('when the application checks are bypassed', () => {
    it.each([
      ['unbalanced entries', [entry(EUR_SOURCE, -100n), entry(EUR_TARGET, 60n)]],
      ['a single entry', [entry(EUR_SOURCE, 0n)]],
      ['mixed currencies', [entry(EUR_SOURCE, -100n), entry(USDC, 100n, Currency.Usdc)]],
      [
        'an entry in another currency than its account',
        [entry(EUR_SOURCE, -100n, Currency.Usdc), entry(USDC, 100n, Currency.Usdc)],
      ],
      ['no entries', []],
    ])('rejects %s at commit', async (_label, entries) => {
      const { db } = await newLedger()

      await expect(
        db.transaction().execute(async (trx) => {
          const { id } = await trx
            .insertInto('ledger_transactions')
            .values({ idempotency_key: 'raw', reason: LedgerReason.PaymentHold })
            .returning('id')
            .executeTakeFirstOrThrow()
          if (entries.length === 0) return
          await trx
            .insertInto('ledger_entries')
            .values(
              entries.map((e) => ({
                transaction_id: id,
                account_id: e.accountId,
                amount: e.amount,
                currency: e.currency,
              })),
            )
            .execute()
        }),
      ).rejects.toThrow(COMMIT_REJECTION)
      const count = await db
        .selectFrom('ledger_transactions')
        .select((eb) => eb.fn.countAll<bigint>().as('n'))
        .executeTakeFirstOrThrow()
      expect(BigInt(count.n)).toBe(0n)
    })
  })

  describe('when posted rows are changed', () => {
    it.each([
      ['UPDATE of an entry', sql`UPDATE ledger_entries SET amount = 1`],
      ['DELETE of an entry', sql`DELETE FROM ledger_entries`],
      ['TRUNCATE of entries', sql`TRUNCATE ledger_entries CASCADE`],
      ['UPDATE of a transaction', sql`UPDATE ledger_transactions SET reason = 'payment_settle'`],
      ['DELETE of a transaction', sql`DELETE FROM ledger_transactions`],
      ['TRUNCATE of transactions', sql`TRUNCATE ledger_transactions CASCADE`],
      ['an account currency change', sql`UPDATE accounts SET currency = 'USDC' WHERE id = 'acme_gmbh_eur'`],
    ])('rejects %s', async (_label, statement) => {
      const { db, ledger } = await newLedger()
      await ledger.post({ entries: transfer(100n), idempotencyKey: 'k1', reason: LedgerReason.PaymentHold })

      await expect(statement.execute(db)).rejects.toThrow(/append-only|currency/)
      expect((await ledger.getBalance(EUR_TARGET)).amount).toBe(100n)
    })
  })

  describe('withTransaction', () => {
    it('commits with the caller and rolls back with it', async () => {
      const { db, ledger } = await newLedger()
      await db
        .transaction()
        .execute((trx) =>
          ledger
            .withTransaction(trx)
            .post({ entries: transfer(10n), idempotencyKey: 'kept', reason: LedgerReason.PaymentHold }),
        )
      await expect(
        db.transaction().execute(async (trx) => {
          await ledger
            .withTransaction(trx)
            .post({ entries: transfer(5n), idempotencyKey: 'dropped', reason: LedgerReason.PaymentHold })
          throw new Error('caller failed after posting')
        }),
      ).rejects.toThrow('caller failed')

      expect((await ledger.getBalance(EUR_TARGET)).amount).toBe(10n)
      expect((await ledger.listTransactions({ limit: 10 })).map((tx) => tx.idempotencyKey)).toStrictEqual(['kept'])
    })
  })

  describe('property: random valid transactions', () => {
    it('leave the sum of all entries at zero', async () => {
      const { db, ledger } = await newLedger()
      const accounts = [EUR_SOURCE, EUR_TARGET, EUR_THIRD]
      const legs = fc.array(
        fc.record({ account: fc.constantFrom(...accounts), amount: fc.bigInt({ min: 1n, max: MAX_LEG_MINOR_UNITS }) }),
        { minLength: 1, maxLength: 5 },
      )
      let counter = 0

      await fc.assert(
        fc.asyncProperty(legs, fc.constantFrom(...accounts), async (credits, debited) => {
          const total = credits.reduce((sum, leg) => sum + leg.amount, 0n)
          const entries = [...credits.map((leg) => entry(leg.account, leg.amount)), entry(debited, -total)]
          counter += 1
          await ledger.post({ entries, idempotencyKey: `prop-${counter}`, reason: LedgerReason.PaymentHold })
          const sum = await db
            .selectFrom('ledger_entries')
            .select((eb) => eb.fn.sum<bigint>('amount').as('total'))
            .executeTakeFirstOrThrow()
          expect(BigInt(sum.total ?? 0n)).toBe(0n)
        }),
        { numRuns: PROPERTY_RUNS },
      )
    })
  })

  describe('concurrency', () => {
    it('keeps one account consistent under parallel postings', async () => {
      const { ledger } = await newLedger()

      await Promise.all(
        Array.from({ length: PARALLEL_POSTINGS }, (_, index) =>
          ledger.post({ entries: transfer(1n), idempotencyKey: `parallel-${index}`, reason: LedgerReason.PaymentHold }),
        ),
      )

      expect(await ledger.getBalance(EUR_SOURCE)).toStrictEqual({
        amount: -BigInt(PARALLEL_POSTINGS),
        currency: Currency.Eur,
      })
      expect((await ledger.getBalance(EUR_TARGET)).amount).toBe(BigInt(PARALLEL_POSTINGS))
    })

    it('posts once when the same idempotency key arrives in parallel', async () => {
      const { ledger } = await newLedger()
      const request = { entries: transfer(7n), idempotencyKey: 'same', reason: LedgerReason.PaymentHold }

      const results = await Promise.all(Array.from({ length: PARALLEL_POSTINGS }, () => ledger.post(request)))

      expect(new Set(results.map((tx) => tx.id)).size).toBe(1)
      expect((await ledger.getBalance(EUR_TARGET)).amount).toBe(7n)
    })

    it('reverses a transaction once when reversals race', async () => {
      const { ledger } = await newLedger()
      const original = await ledger.post({
        entries: transfer(9n),
        idempotencyKey: 'k1',
        reason: LedgerReason.PaymentHold,
      })

      const results = await Promise.allSettled(
        Array.from({ length: 5 }, (_, index) =>
          ledger.reverse({ transactionId: original.id, idempotencyKey: `r${index}` }),
        ),
      )

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
      expect(
        results.filter((result) => result.status === 'rejected').every((r) => r.reason instanceof ConflictError),
      ).toBe(true)
      expect((await ledger.getBalance(EUR_TARGET)).amount).toBe(0n)
    })
  })
})
