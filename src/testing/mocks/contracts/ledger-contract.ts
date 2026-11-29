import { describe, expect, it } from 'vitest'

import type { LedgerEntry, LedgerReader, LedgerWriter } from '../../../ledger/types'
import { LedgerReason } from '../../../ledger/types'
import type { AccountId } from '../../../types/ids'
import { transactionIdSchema } from '../../../types/ids'
import { Currency, toMinorUnits } from '../../../types/money'

const HUNDRED_EUR = 10_000n
const SIXTY_EUR = 6_000n

/** Accounts a ledger implementation must provide to run the contract: two in EUR and one in USDC. */
export interface LedgerContractFixture {
  readonly writer: LedgerWriter
  readonly reader: LedgerReader
  readonly eurSource: AccountId
  readonly eurTarget: AccountId
  readonly usdc: AccountId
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

    describe('reverse', () => {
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

        expect(accounts.map((account) => account.id)).toContain(f.eurSource)
        expect(await f.reader.getAccountByName(source.name)).toStrictEqual(source)
        expect((await f.reader.listTransactions({ limit: 10 })).map((tx) => tx.id)).toStrictEqual([newer.id, older.id])
        expect(await f.reader.listTransactions({ limit: 1 })).toHaveLength(1)
      })

      it('rejects an unknown account', async () => {
        const f = await createFixture()

        await expect(f.reader.getAccountByName('no_such_account')).rejects.toThrow()
      })
    })
  })
}

function transfer(f: LedgerContractFixture, amount: bigint): LedgerEntry[] {
  return [entry(f.eurSource, -amount), entry(f.eurTarget, amount)]
}

function entry(accountId: AccountId, amount: bigint, currency: Currency = Currency.Eur): LedgerEntry {
  return { accountId, amount: toMinorUnits(amount), currency }
}
