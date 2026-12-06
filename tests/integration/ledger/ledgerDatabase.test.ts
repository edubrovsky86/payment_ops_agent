import fc from 'fast-check'
import { sql } from 'kysely'
import { afterAll, describe, expect, it } from 'vitest'

import { ConflictError, ValidationError } from '../../../contract/errors/app.errors'
import { LedgerRepository } from '../../../src/ledger/ledgerRepository/ledger.repository'
import { describeLedgerContract } from '../../../src/testing/mocks/contracts/ledgerContract'
import { LedgerReason } from '../../../contract/ledger/ledger.enums'
import { accountIdSchema, caseIdSchema, paymentIdSchema } from '../../../contract/ids/entityIds.types'
import { Currency } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minorUnits'
import { TestDatabases } from './testDatabase'

import type { Database } from '../../../src/db'
import type { LedgerEntry } from '../../../src/ledger'
import type { AccountId, CaseId } from '../../../contract/ids/entityIds.types'

const databaseUrl = process.env['DATABASE_URL'] ?? 'postgres://app:app@localhost:5432/app'
const EUR_SOURCE = accountIdSchema.parse('acme_gmbh_eur')
const EUR_TARGET = accountIdSchema.parse('bluebird_sas_eur')
const EUR_THIRD = accountIdSchema.parse('cobalt_bv_eur')
const USDC = accountIdSchema.parse('acme_gmbh_usdc')
const PARALLEL_POSTINGS = 25
const PROPERTY_RUNS = 100
const MAX_LEG_MINOR_UNITS = 1_000_000_000_000n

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

/** Idempotency keys of `insertRaw`, unique within a run. */
let rawPostings = 0

/** Posts a transaction with plain SQL, past every application check, so only the database's rules apply. */
async function insertRaw(db: Database, reversesId: string | null, entries: readonly LedgerEntry[]): Promise<void> {
  rawPostings += 1

  await db.transaction().execute(async (trx) => {
    const { id } = await trx
      .insertInto('ledger_transactions')
      .values({
        idempotency_key: `raw-${rawPostings}`,
        reason: reversesId === null ? LedgerReason.PaymentHold : LedgerReason.Reversal,
        reverses_id: reversesId,
      })
      .returning('id')
      .executeTakeFirstOrThrow()

    await trx
      .insertInto('ledger_entries')
      .values(
        entries.map((e) => ({ transaction_id: id, account_id: e.accountId, amount: e.amount, currency: e.currency })),
      )
      .execute()
  })
}

/** A failed payment and its case, so a posting can reference a case that exists. */
async function insertCase(db: Database): Promise<CaseId> {
  await db
    .insertInto('payments')
    .values({
      id: 'pay-1',
      idempotency_key: 'pay-1',
      rail: 'sepa',
      status: 'failed',
      amount: 100n,
      currency: Currency.Eur,
      debit_account_id: EUR_SOURCE,
      debtor_name: 'Acme GmbH',
      debtor_account: 'DE00000000000000000099',
      creditor_name: 'Hans Becker',
      creditor_account: 'FR1420041010050500013M02606',
      remittance_text: 'Invoice 42',
    })
    .execute()
  await db
    .insertInto('cases')
    .values({ id: 'case-1', payment_id: 'pay-1', status: 'new', route: 'rules', evidence: {} })
    .execute()

  return caseIdSchema.parse('case-1')
}

describeLedgerContract('postgres', async () => {
  const { db, ledger } = await newLedger()

  return {
    writer: ledger,
    reader: ledger,
    eurSource: EUR_SOURCE,
    eurTarget: EUR_TARGET,
    usdc: USDC,
    caseId: await insertCase(db),
  }
})

describe('ledger database rules', () => {
  describe('when the application checks are bypassed', () => {
    it.each([
      ['unbalanced entries', 'does not sum to zero', [entry(EUR_SOURCE, -100n), entry(EUR_TARGET, 60n)]],
      ['a single entry', 'at least two entries', [entry(EUR_SOURCE, 100n)]],
      ['mixed currencies', 'mixes currencies', [entry(EUR_SOURCE, -100n), entry(USDC, 100n, Currency.Usdc)]],
      [
        'an entry in another currency than its account',
        'another currency than its account',
        [entry(EUR_SOURCE, -100n, Currency.Usdc), entry(USDC, 100n, Currency.Usdc)],
      ],
      ['no entries', 'at least two entries', []],
    ])('rejects %s at commit', async (_label, message, entries) => {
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
      ).rejects.toThrow(message)

      const count = await db
        .selectFrom('ledger_transactions')
        .select((eb) => eb.fn.countAll<bigint>().as('n'))
        .executeTakeFirstOrThrow()

      expect(BigInt(count.n)).toBe(0n)
    })
  })

  describe('when the application checks are bypassed for a reversal or an entry', () => {
    it('rejects a reversal that does not mirror the original', async () => {
      const { db, ledger } = await newLedger()
      const original = await ledger.post({
        entries: transfer(100n),
        idempotencyKey: 'k1',
        reason: LedgerReason.PaymentHold,
      })

      await expect(insertRaw(db, original.id, [entry(EUR_SOURCE, 40n), entry(EUR_TARGET, -40n)])).rejects.toThrow(
        'does not mirror',
      )
      await expect(insertRaw(db, original.id, [entry(EUR_SOURCE, 100n), entry(EUR_THIRD, -100n)])).rejects.toThrow(
        'does not mirror',
      )
      await insertRaw(db, original.id, [entry(EUR_SOURCE, 100n), entry(EUR_TARGET, -100n)])
      expect((await ledger.getBalance(EUR_TARGET)).amount).toBe(0n)
    })

    it('rejects a reversal of a reversal', async () => {
      const { db, ledger } = await newLedger()
      const original = await ledger.post({
        entries: transfer(100n),
        idempotencyKey: 'k1',
        reason: LedgerReason.PaymentHold,
      })
      const reversal = await ledger.reverse({ transactionId: original.id, idempotencyKey: 'k2' })

      await expect(insertRaw(db, reversal.id, transfer(100n))).rejects.toThrow('reverses a reversal')
    })

    it('rejects a zero entry', async () => {
      const { db } = await newLedger()

      await expect(insertRaw(db, null, [entry(EUR_SOURCE, 0n), entry(EUR_TARGET, 0n)])).rejects.toThrow(
        /ledger_entries_amount_not_zero/,
      )
    })

    it('rejects a transaction that names a case that does not exist', async () => {
      const { ledger } = await newLedger()

      await expect(
        ledger.post({
          entries: transfer(1n),
          idempotencyKey: 'k1',
          reason: LedgerReason.PaymentRelease,
          reference: { caseId: caseIdSchema.parse('no-such-case') },
        }),
      ).rejects.toThrow(/ledger_transactions_case_id_fkey/)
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

  describe('when entries are added to a posted transaction', () => {
    it('rejects them even when they balance', async () => {
      const { db, ledger } = await newLedger()

      const posted = await ledger.post({
        entries: transfer(100n),
        idempotencyKey: 'k1',
        reason: LedgerReason.PaymentHold,
      })

      await expect(
        db
          .insertInto('ledger_entries')
          .values(
            transfer(5n).map((e) => ({
              transaction_id: posted.id,
              account_id: e.accountId,
              amount: e.amount,
              currency: e.currency,
            })),
          )
          .execute(),
      ).rejects.toThrow('Entries cannot be added to the posted transaction')

      expect((await ledger.getTransaction(posted.id)).entries).toStrictEqual(transfer(100n))
    })
  })

  describe('post with the reversal reason', () => {
    it('is rejected, because reversals go through reverse()', async () => {
      const { ledger } = await newLedger()

      await expect(
        ledger.post({ entries: transfer(1n), idempotencyKey: 'k1', reason: LedgerReason.Reversal }),
      ).rejects.toBeInstanceOf(ValidationError)
    })
  })

  describe('reads that hide a case route', () => {
    it('leave out a posting linked by the case alone and one linked by its payment alone', async () => {
      const { db, ledger } = await newLedger()
      const caseId = await insertCase(db)

      await db.updateTable('cases').set({ route: 'compliance' }).where('id', '=', caseId).execute()
      const post = (key: string, reference?: Parameters<typeof ledger.post>[0]['reference']): Promise<unknown> =>
        ledger.post({
          entries: [entry(EUR_SOURCE, -1n), entry(EUR_TARGET, 1n)],
          idempotencyKey: key,
          reason: LedgerReason.PaymentHold,
          ...(reference ? { reference } : {}),
        })

      await post('by-case', { caseId })
      await post('by-payment', { paymentId: paymentIdSchema.parse('pay-1') })
      await post('unlinked')
      const hidden = { excludeCaseRoute: 'compliance' }

      expect({
        listed: (await ledger.listTransactions({ limit: 10, offset: 0, ...hidden })).map((t) => t.idempotencyKey),
        counted: await ledger.countTransactions(hidden),
        all: await ledger.countTransactions({}),
      }).toStrictEqual({ listed: ['unlinked'], counted: 1, all: 3 })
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

    it('keeps the global sum at zero and each balance equal to its committed entries', async () => {
      const { db, ledger } = await newLedger()
      const accounts = [EUR_SOURCE, EUR_TARGET, EUR_THIRD]

      const posted = await Promise.all(
        Array.from({ length: PARALLEL_POSTINGS * 2 }, (_, index) => {
          const from = accounts[index % accounts.length] as AccountId
          const to = accounts[(index + 1) % accounts.length] as AccountId
          const amount = BigInt(index + 1)

          return ledger.post({
            entries: [entry(from, -amount), entry(to, amount)],
            idempotencyKey: `mixed-${index}`,
            reason: LedgerReason.PaymentHold,
          })
        }),
      )

      const committed = posted.flatMap((tx) => tx.entries)

      for (const account of accounts) {
        const expected = committed.filter((e) => e.accountId === account).reduce((sum, e) => sum + e.amount, 0n)

        expect((await ledger.getBalance(account)).amount).toBe(expected)
      }

      const total = await db
        .selectFrom('ledger_entries')
        .select((eb) => eb.fn.sum<bigint>('amount').as('total'))
        .executeTakeFirstOrThrow()

      expect(BigInt(total.total ?? 0n)).toBe(0n)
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
