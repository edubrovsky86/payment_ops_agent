import { describe, expect, it } from 'vitest'

import type { LedgerReader, LedgerEntry, LedgerWriter } from '../../../ledger'
import { LedgerReason } from '../../../../contract/ledger/ledger.enums'
import { transactionIdSchema } from '../../../../contract/ids/entityIds.types'
import type { AccountId, CaseId } from '../../../../contract/ids/entityIds.types'
import { ConflictError } from '../../../../contract/errors/app.errors'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minorUnits'

const HUNDRED_EUR = 10_000n
const SIXTY_EUR = 6_000n

/** Accounts a ledger implementation must provide to run the contract: two in EUR and one in USDC. */
export interface LedgerContractFixture {
  readonly writer: LedgerWriter
  readonly reader: LedgerReader
  readonly eurSource: AccountId
  readonly eurTarget: AccountId
  readonly usdc: AccountId
  /** A case that exists in the store, for postings that reference one (the database requires it to exist). */
  readonly caseId: CaseId
}

function entry(accountId: AccountId, amount: bigint, currency: Currency = Currency.Eur): LedgerEntry {
  return { accountId, amount: toMinorUnits(amount), currency }
}

function transfer(f: LedgerContractFixture, amount: bigint): LedgerEntry[] {
  return [entry(f.eurSource, -amount), entry(f.eurTarget, amount)]
}

/**
 * Registers the contract every `LedgerWriter` and `LedgerReader` pair must pass, the mock and the real one.
 * @param name - name of the implementation under test
 * @param createFixture - builds a fresh ledger with its accounts for each test
 */
export function describeLedgerContract(name: string, createFixture: () => Promise<LedgerContractFixture>): void {
  describe(`${name} ledger contract`, () => {
    describe('post', () => {
      it('derives balances from the posted entries and returns the transaction', async () => {
        const f = await createFixture()

        const transaction = await f.writer.post({
          entries: transfer(f, HUNDRED_EUR),
          idempotencyKey: 'k1',
          reason: LedgerReason.PaymentHold,
        })

        expect(transaction).toMatchObject({ idempotencyKey: 'k1', reason: LedgerReason.PaymentHold, reversesId: null })
        expect(transaction.entries).toStrictEqual(transfer(f, HUNDRED_EUR))
        expect(await f.reader.getTransaction(transaction.id)).toStrictEqual(transaction)
        expect(await f.reader.getBalance(f.eurSource)).toStrictEqual({ amount: -HUNDRED_EUR, currency: Currency.Eur })
        expect(await f.reader.getBalance(f.eurTarget)).toStrictEqual({ amount: HUNDRED_EUR, currency: Currency.Eur })
      })

      it('returns the original transaction when the idempotency key repeats, and posts once', async () => {
        const f = await createFixture()
        const request = { entries: transfer(f, HUNDRED_EUR), idempotencyKey: 'k1', reason: LedgerReason.PaymentHold }
        const first = await f.writer.post(request)
        const second = await f.writer.post(request)

        expect(second.id).toBe(first.id)
        expect((await f.reader.getBalance(f.eurTarget)).amount).toBe(HUNDRED_EUR)
      })

      it.each([
        [
          'unbalanced entries',
          (f: LedgerContractFixture): LedgerEntry[] => [
            entry(f.eurSource, -HUNDRED_EUR),
            entry(f.eurTarget, SIXTY_EUR),
          ],
        ],
        ['a single entry', (f: LedgerContractFixture): LedgerEntry[] => [entry(f.eurSource, 0n)]],
        [
          'mixed currencies',
          (f: LedgerContractFixture): LedgerEntry[] => [
            entry(f.eurSource, -HUNDRED_EUR),
            entry(f.usdc, HUNDRED_EUR, Currency.Usdc),
          ],
        ],
        [
          'an entry in another currency than its account',
          (f: LedgerContractFixture): LedgerEntry[] => [
            entry(f.eurSource, -HUNDRED_EUR, Currency.Usdc),
            entry(f.usdc, HUNDRED_EUR, Currency.Usdc),
          ],
        ],
      ])('rejects %s and changes no balance', async (_label, build) => {
        const f = await createFixture()

        await expect(
          f.writer.post({ entries: build(f), idempotencyKey: 'bad', reason: LedgerReason.PaymentHold }),
        ).rejects.toThrow()

        expect((await f.reader.getBalance(f.eurSource)).amount).toBe(0n)
        expect((await f.reader.getBalance(f.eurTarget)).amount).toBe(0n)
      })
    })

    describe('references and conflicts', () => {
      it('keeps the payment and case reference, and an empty one when none is given', async () => {
        const f = await createFixture()
        const reference = { caseId: f.caseId }

        const withReference = await f.writer.post({
          entries: transfer(f, 1n),
          idempotencyKey: 'k1',
          reason: LedgerReason.PaymentHold,
          reference,
        })

        const without = await f.writer.post({
          entries: transfer(f, 1n),
          idempotencyKey: 'k2',
          reason: LedgerReason.PaymentHold,
        })

        expect(withReference.reference).toStrictEqual(reference)
        expect(without.reference).toStrictEqual({})
      })

      it('throws a conflict when an idempotency key repeats with a different request', async () => {
        const f = await createFixture()

        await f.writer.post({ entries: transfer(f, 1n), idempotencyKey: 'k1', reason: LedgerReason.PaymentHold })

        await expect(
          f.writer.post({ entries: transfer(f, 2n), idempotencyKey: 'k1', reason: LedgerReason.PaymentHold }),
        ).rejects.toBeInstanceOf(ConflictError)

        expect((await f.reader.getBalance(f.eurTarget)).amount).toBe(1n)
      })
    })

    describe('reverse', () => {
      it('returns the original reversal when the same reverse repeats', async () => {
        const f = await createFixture()

        const original = await f.writer.post({
          entries: transfer(f, 5n),
          idempotencyKey: 'k1',
          reason: LedgerReason.PaymentHold,
        })

        const first = await f.writer.reverse({ transactionId: original.id, idempotencyKey: 'r1' })
        const again = await f.writer.reverse({ transactionId: original.id, idempotencyKey: 'r1' })

        expect(again.id).toBe(first.id)
      })

      it('throws a conflict when a transaction is reversed twice, or a reversal is reversed', async () => {
        const f = await createFixture()

        const original = await f.writer.post({
          entries: transfer(f, 5n),
          idempotencyKey: 'k1',
          reason: LedgerReason.PaymentHold,
        })

        const reversal = await f.writer.reverse({ transactionId: original.id, idempotencyKey: 'r1' })

        await expect(f.writer.reverse({ transactionId: original.id, idempotencyKey: 'r2' })).rejects.toBeInstanceOf(
          ConflictError,
        )

        await expect(f.writer.reverse({ transactionId: reversal.id, idempotencyKey: 'r3' })).rejects.toBeInstanceOf(
          ConflictError,
        )
      })

      it('posts the opposite entries linked to the original and restores the balances', async () => {
        const f = await createFixture()

        const original = await f.writer.post({
          entries: transfer(f, HUNDRED_EUR),
          idempotencyKey: 'k1',
          reason: LedgerReason.PaymentHold,
        })

        const reversal = await f.writer.reverse({ transactionId: original.id, idempotencyKey: 'r1' })

        expect(reversal).toMatchObject({ reason: LedgerReason.Reversal, reversesId: original.id })
        expect(reversal.entries).toStrictEqual([entry(f.eurSource, HUNDRED_EUR), entry(f.eurTarget, -HUNDRED_EUR)])
        expect((await f.reader.getBalance(f.eurSource)).amount).toBe(0n)
        expect((await f.reader.getBalance(f.eurTarget)).amount).toBe(0n)
      })

      it('rejects a transaction that does not exist', async () => {
        const f = await createFixture()

        await expect(
          f.writer.reverse({ transactionId: transactionIdSchema.parse('missing'), idempotencyKey: 'r1' }),
        ).rejects.toThrow()
      })
    })

    describe('reads', () => {
      it('lists every account with the same balance getBalance gives, by name', async () => {
        const f = await createFixture()

        await f.writer.post({ entries: transfer(f, 3n), idempotencyKey: 'k1', reason: LedgerReason.PaymentHold })

        const accounts = await f.reader.listAccounts()
        const expected = await Promise.all(
          accounts.map(async (account) => ({ ...account, balance: (await f.reader.getBalance(account.id)).amount })),
        )

        expect(await f.reader.listAccountBalances()).toStrictEqual(
          expected.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
        )
      })

      it('lists accounts and finds them by id and name, newest transaction first', async () => {
        const f = await createFixture()
        const accounts = await f.reader.listAccounts()
        const source = await f.reader.getAccount(f.eurSource)

        const older = await f.writer.post({
          entries: transfer(f, 1n),
          idempotencyKey: 'k1',
          reason: LedgerReason.PaymentHold,
        })

        const newer = await f.writer.post({
          entries: transfer(f, 2n),
          idempotencyKey: 'k2',
          reason: LedgerReason.PaymentHold,
        })

        const forCase = await f.writer.post({
          entries: transfer(f, 3n),
          idempotencyKey: 'k3',
          reason: LedgerReason.PaymentHold,
          reference: { caseId: f.caseId },
        })

        expect(accounts.map((account) => account.id)).toContain(f.eurSource)
        expect(await f.reader.getAccountByName(source.name)).toStrictEqual(source)

        expect((await f.reader.listTransactions({ limit: 10 })).map((tx) => tx.id)).toStrictEqual([
          forCase.id,
          newer.id,
          older.id,
        ])

        expect(await f.reader.listTransactions({ limit: 1 })).toHaveLength(1)
        expect((await f.reader.listTransactions({ limit: 2, offset: 1 })).map((tx) => tx.id)).toStrictEqual([
          newer.id,
          older.id,
        ])
        expect(await f.reader.countTransactions({})).toBeGreaterThanOrEqual(3)
        expect(await f.reader.countTransactions({ caseId: f.caseId })).toBe(1)

        expect((await f.reader.listTransactions({ limit: 10, caseId: f.caseId })).map((tx) => tx.id)).toStrictEqual([
          forCase.id,
        ])
      })

      it('rejects an unknown account', async () => {
        const f = await createFixture()

        await expect(f.reader.getAccountByName('no_such_account')).rejects.toThrow()
      })
    })
  })
}
