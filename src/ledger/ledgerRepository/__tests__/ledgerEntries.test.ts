import { describe, expect, it } from 'vitest'

import { ValidationError } from '../../../../contract/errors/app.errors'
import { LedgerReason, AccountKind } from '../../../../contract/ledger/ledger.enums'
import { accountIdSchema, caseIdSchema, transactionIdSchema } from '../../../../contract/ids/entityIds.types'
import { Currency } from '../../../../contract/money/currency'
import { toMinorUnits } from '../../../../contract/money/minorUnits'
import { assertValidEntries, isSameRequest, negateEntries, transferEntries } from '../ledgerEntries'

import type { LedgerAccount, LedgerEntry, LedgerTransaction } from '../../shared/ledger.types'

const eurA = accountIdSchema.parse('a')
const eurB = accountIdSchema.parse('b')
const usdc = accountIdSchema.parse('u')

const accounts = new Map<LedgerAccount['id'], LedgerAccount>(
  [
    { id: eurA, name: 'a', kind: AccountKind.Customer, currency: Currency.Eur },
    { id: eurB, name: 'b', kind: AccountKind.Customer, currency: Currency.Eur },
    { id: usdc, name: 'u', kind: AccountKind.Customer, currency: Currency.Usdc },
  ].map((account) => [account.id, account]),
)

function entry(accountId: LedgerEntry['accountId'], amount: bigint, currency: Currency = Currency.Eur): LedgerEntry {
  return { accountId, amount: toMinorUnits(amount), currency }
}

describe('assertValidEntries', () => {
  describe('when the entries are balanced and in the account currency', () => {
    it('accepts them', () => {
      expect(() => assertValidEntries([entry(eurA, -5n), entry(eurB, 5n)], accounts)).not.toThrow()
    })
  })

  describe('when a rule is broken', () => {
    it.each([
      ['fewer than two entries', [entry(eurA, 0n)]],
      ['unbalanced entries', [entry(eurA, -5n), entry(eurB, 4n)]],
      ['mixed currencies', [entry(eurA, -5n), entry(usdc, 5n, Currency.Usdc)]],
      ['a currency other than the account', [entry(eurA, -5n, Currency.Usdc), entry(usdc, 5n, Currency.Usdc)]],
      ['an unknown account', [entry(eurA, -5n), entry(accountIdSchema.parse('zzz'), 5n)]],
    ])('rejects %s', (_label, entries) => {
      expect(() => assertValidEntries(entries, accounts)).toThrow(ValidationError)
    })
  })
})

describe('negateEntries', () => {
  it('flips every amount and keeps order, account and currency', () => {
    expect(negateEntries([entry(eurA, -5n), entry(eurB, 5n)])).toStrictEqual([entry(eurA, 5n), entry(eurB, -5n)])
  })
})

describe('isSameRequest', () => {
  const stored: LedgerTransaction = {
    id: transactionIdSchema.parse('t1'),
    idempotencyKey: 'k',
    reason: LedgerReason.PaymentHold,
    reversesId: null,
    reference: {},
    createdAt: new Date(0),
    entries: [entry(eurA, -5n), entry(eurB, 5n)],
  }

  it('is true for the same reason and entries, false when either differs', () => {
    const request = { entries: stored.entries, idempotencyKey: 'k', reason: LedgerReason.PaymentHold }

    expect(isSameRequest(stored, request)).toBe(true)
    expect(isSameRequest(stored, { ...request, reason: LedgerReason.PaymentSettle })).toBe(false)
    expect(isSameRequest(stored, { ...request, entries: [entry(eurA, -6n), entry(eurB, 6n)] })).toBe(false)
    expect(isSameRequest(stored, { ...request, entries: [entry(eurA, -5n)] })).toBe(false)
    expect(isSameRequest(stored, { ...request, entries: [entry(eurB, 5n), entry(eurA, -5n)] })).toBe(true)
    expect(isSameRequest(stored, { ...request, reference: { caseId: caseIdSchema.parse('c1') } })).toBe(false)
  })
})

describe('transferEntries', () => {
  it('moves the amount out of the first account and into the second', () => {
    const from = accountIdSchema.parse('a')
    const to = accountIdSchema.parse('b')

    expect(transferEntries({ from, to }, { amount: toMinorUnits(250n), currency: Currency.Usdc })).toStrictEqual([
      { accountId: from, amount: -250n, currency: Currency.Usdc },
      { accountId: to, amount: 250n, currency: Currency.Usdc },
    ])
  })
})
