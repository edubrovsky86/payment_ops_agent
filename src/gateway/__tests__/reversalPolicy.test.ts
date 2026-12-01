import { describe, expect, it } from 'vitest'

import {
  ReversalRefusalCode,
  mayHandleReversal,
  previousDecision,
  reversalRefusal,
  reversalReviewerRefusal,
} from '../reversalPolicy'
import { PolicyActorType } from '../policy'
import { AccountKind, LedgerReason } from '../../../contract/ledger/ledgerEnums'
import { ApprovalDecision } from '../../../contract/gateway/proposal'
import { CaseRoute } from '../../../contract/cases/caseEnums'
import { PaymentStatus } from '../../../contract/payments/payment'
import { RailName } from '../../../contract/rails/railTypes'
import { Role } from '../../../contract/auth/session'
import { Currency } from '../../../contract/money/currency'
import { accountIdSchema, transactionIdSchema } from '../../../contract/ids/entityIds'
import { toMinorUnits } from '../../../contract/money/minorUnits'

import type { ReversalFacts } from '../reversalPolicy'
import type { UserActor } from '../policy'

const CUSTOMER = accountIdSchema.parse('acme_gmbh_eur')
const FUNDING = accountIdSchema.parse('funding_sepa')
const AMOUNT = 10_000n

/** A funding of 100.00 EUR to a customer who still holds it, with no payment and nothing open. */
function facts(overrides: Partial<ReversalFacts> = {}): ReversalFacts {
  return {
    reason: LedgerReason.Funding,
    entries: [
      { accountId: FUNDING, amount: toMinorUnits(-AMOUNT), currency: Currency.Eur },
      { accountId: CUSTOMER, amount: toMinorUnits(AMOUNT), currency: Currency.Eur },
    ],
    reversedBy: null,
    otherOpenRequest: false,
    payment: null,
    accounts: new Map([
      [FUNDING, { kind: AccountKind.System, balance: toMinorUnits(-AMOUNT) }],
      [CUSTOMER, { kind: AccountKind.Customer, balance: toMinorUnits(AMOUNT) }],
    ]),
    ...overrides,
  }
}

function user(name: string, role: Role = Role.Ops): UserActor {
  return { type: PolicyActorType.UserActor, name, role }
}

describe('reversalRefusal', () => {
  it('allows a posting whose customer still holds the money', () => {
    expect(reversalRefusal(facts())).toBeUndefined()
  })

  it('refuses a reversal, a reversed transaction and one with a request already open, in that order', () => {
    const reversedBy = transactionIdSchema.parse('tx-reversal')

    expect([
      reversalRefusal(facts({ reason: LedgerReason.Reversal, reversedBy, otherOpenRequest: true }))?.code,
      reversalRefusal(facts({ reversedBy, otherOpenRequest: true }))?.code,
      reversalRefusal(facts({ otherOpenRequest: true }))?.code,
    ]).toStrictEqual([
      ReversalRefusalCode.ReversalOfReversal,
      ReversalRefusalCode.AlreadyReversed,
      ReversalRefusalCode.RequestAlreadyOpen,
    ])
  })

  describe('when the transaction belongs to a payment', () => {
    it.each([
      [PaymentStatus.Created, RailName.Sepa],
      [PaymentStatus.Submitted, RailName.Stablecoin],
      [PaymentStatus.Failed, RailName.Sepa],
      [PaymentStatus.Returned, RailName.Sepa],
      [PaymentStatus.Settled, RailName.Sepa],
    ])('refuses while a %s %s payment still has a lifecycle step left', (status, rail) => {
      expect(reversalRefusal(facts({ payment: { status, rail } }))).toStrictEqual({
        code: ReversalRefusalCode.PaymentNotFinal,
        reason: `The payment is ${status}: a posting of a payment in flight is reversed only once the payment is final`,
      })
    })

    it.each([
      [PaymentStatus.Rejected, RailName.Sepa],
      [PaymentStatus.Resolved, RailName.Sepa],
      [PaymentStatus.Settled, RailName.Stablecoin],
    ])('allows it once a %s %s payment is final', (status, rail) => {
      expect(reversalRefusal(facts({ payment: { status, rail } }))).toBeUndefined()
    })
  })

  describe('when the reversal debits a customer account', () => {
    it('refuses when the balance would go below zero, summing every entry on the account', () => {
      const split = facts({
        entries: [
          { accountId: FUNDING, amount: toMinorUnits(-AMOUNT), currency: Currency.Eur },
          { accountId: CUSTOMER, amount: toMinorUnits(AMOUNT / 2n), currency: Currency.Eur },
          { accountId: CUSTOMER, amount: toMinorUnits(AMOUNT / 2n), currency: Currency.Eur },
        ],
        accounts: new Map([
          [FUNDING, { kind: AccountKind.System, balance: toMinorUnits(-AMOUNT) }],
          [CUSTOMER, { kind: AccountKind.Customer, balance: toMinorUnits(AMOUNT - 1n) }],
        ]),
      })

      expect(reversalRefusal(split)).toStrictEqual({
        code: ReversalRefusalCode.CustomerBalanceTooLow,
        reason: 'Customer account acme_gmbh_eur no longer holds the amount the reversal takes back',
      })
    })

    it('lets a system account go below zero, as funding accounts are by design', () => {
      const credited = facts({
        accounts: new Map([
          [FUNDING, { kind: AccountKind.System, balance: toMinorUnits(-AMOUNT) }],
          [CUSTOMER, { kind: AccountKind.Customer, balance: toMinorUnits(AMOUNT) }],
        ]),
        entries: [
          { accountId: CUSTOMER, amount: toMinorUnits(-AMOUNT), currency: Currency.Eur },
          { accountId: FUNDING, amount: toMinorUnits(AMOUNT), currency: Currency.Eur },
        ],
      })

      expect(reversalRefusal(credited)).toBeUndefined()
    })
  })
})

describe('reversalReviewerRefusal', () => {
  it('refuses the requester as approver under any spelling, and lets them reject', () => {
    expect(reversalReviewerRefusal('Ana', user(' ANA '), ApprovalDecision.Approve)).toStrictEqual({
      code: ReversalRefusalCode.RequesterCannotApprove,
      reason: 'The requester of a reversal cannot approve it',
    })
    expect(reversalReviewerRefusal('Ana', user('Ana'), ApprovalDecision.Reject)).toBeUndefined()
    expect(reversalReviewerRefusal('Ana', user('Ben'), ApprovalDecision.Approve)).toBeUndefined()
  })
})

describe('mayHandleReversal', () => {
  it('keeps a compliance case posting for compliance, and the rest for both roles', () => {
    expect([
      mayHandleReversal(Role.Ops, CaseRoute.Compliance),
      mayHandleReversal(Role.Compliance, CaseRoute.Compliance),
      mayHandleReversal(Role.Ops, CaseRoute.Agent),
      mayHandleReversal(Role.Ops, undefined),
    ]).toStrictEqual([false, true, true, true])
  })
})

describe('previousDecision', () => {
  it('finds the reviewer decision by name, ignoring case and spaces', () => {
    const decisions = [{ reviewer: 'Ben', decision: ApprovalDecision.Approve }]

    expect([previousDecision(decisions, ' ben'), previousDecision(decisions, 'Cy')]).toStrictEqual([
      ApprovalDecision.Approve,
      undefined,
    ])
  })
})
