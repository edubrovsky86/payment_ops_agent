import { describe, expect, it } from 'vitest'

import { caseRecordFixture, evidenceFixture, storedProposalFixture } from '../../__tests__/evidence-fixture'
import { buildResendRequest } from '../fix-plan/build-resend-request'
import { planFix } from '../fix-plan/fix-plan'
import { planFixPosting } from '../fix-plan/fix-posting'
import { previewFix } from '../fix-plan/fix-preview'
import { OpenProposalType } from '../open-proposal'
import { UnreachableError } from '../../../../contract/errors/app.errors'
import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { LedgerReason } from '../../../../contract/ledger/ledger-enums.consts'
import { toMinorUnits } from '../../../../contract/money/minor-units'
import { RailName } from '../../../../contract/rails/rail-types'
import { accountIdSchema, proposalIdSchema } from '../../../../contract/ids/entity-ids.types'
import { ProposalSource, proposalSchema } from '../../../../contract/gateway/proposal.types'

import type { OpenProposal } from '../open-proposal'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

const RAIL_ACCOUNTS = { suspense: accountIdSchema.parse('suspense_sepa'), holds: accountIdSchema.parse('holds_sepa') }
const AMOUNT = toMinorUnits(10_000n)
const NEGATIVE_AMOUNT = toMinorUnits(-10_000n)

const RETURN_POSTING = {
  reason: LedgerReason.FixReturnToSender,
  entries: [
    { accountId: 'suspense_sepa', amount: NEGATIVE_AMOUNT, currency: 'EUR' },
    { accountId: 'customer-eur', amount: AMOUNT, currency: 'EUR' },
  ],
}

function proposal(action: FixAction, params: Record<string, string> = {}): Proposal {
  return proposalSchema.parse({ action, params, confidence: 'high', reasoning: 'r', evidenceRefs: [] })
}

function resend(params: Record<string, string>) {
  const parsed = proposal(FixAction.ResendCorrected, params)

  if (parsed.action !== FixAction.ResendCorrected) throw new Error('unreachable')

  return parsed
}

function open(real: Proposal): OpenProposal {
  const evidence = evidenceFixture()

  return {
    type: OpenProposalType.OpenProposal,
    stored: storedProposalFixture(real, { source: ProposalSource.Rules, name: 'rules' }),
    record: caseRecordFixture(evidence),
    real,
  }
}

describe('planFix', () => {
  it.each([
    [
      'return_to_sender posts suspense to the customer and closes the case',
      proposal(FixAction.ReturnToSender),
      { type: 'returnFix', posting: RETURN_POSTING, caseStatus: 'closed' },
    ],
    [
      'resend_corrected creates the corrected payment, posts suspense to holds and closes the case',
      proposal(FixAction.ResendCorrected, { creditorName: 'Robert Smith' }),
      {
        type: 'resendFix',
        resend: buildResendRequest(
          evidenceFixture(),
          resend({ creditorName: 'Robert Smith' }),
          proposalIdSchema.parse('prop-1'),
        ),
        posting: {
          reason: LedgerReason.FixResendCorrected,
          entries: [
            { accountId: 'suspense_sepa', amount: NEGATIVE_AMOUNT, currency: 'EUR' },
            { accountId: 'holds_sepa', amount: AMOUNT, currency: 'EUR' },
          ],
        },
        caseStatus: 'closed',
      },
    ],
    [
      'request_info moves no money and waits for the customer',
      proposal(FixAction.RequestInfo, { message: 'Please confirm the IBAN.' }),
      { type: 'infoRequestFix', caseStatus: 'awaiting_info' },
    ],
  ])('%s', (_name, real, expected) => {
    expect(planFix(open(real), RAIL_ACCOUNTS)).toStrictEqual(expected)
  })

  it('refuses escalate, which is never approved', () => {
    expect(() => planFix(open(proposal(FixAction.Escalate, { reason: 'unclear' })), RAIL_ACCOUNTS)).toThrow(
      new UnreachableError('An escalation needs no approval'),
    )
  })
})

describe('previewFix', () => {
  it('shows the entries approval would post, and none for a fix that moves no money', () => {
    expect([
      previewFix(open(proposal(FixAction.ReturnToSender)), RAIL_ACCOUNTS),
      previewFix(open(proposal(FixAction.RequestInfo, { message: 'Please confirm.' })), RAIL_ACCOUNTS),
    ]).toStrictEqual([
      { type: 'fixPreview', entries: RETURN_POSTING.entries },
      { type: 'fixPreview', entries: [] },
    ])
  })
})

describe('planFixPosting', () => {
  describe('when the fix is return_to_sender', () => {
    it('moves the amount from suspense to the customer account', () => {
      expect(planFixPosting(FixAction.ReturnToSender, evidenceFixture(), RAIL_ACCOUNTS)).toStrictEqual(RETURN_POSTING)
    })
  })

  describe('when the fix is resend_corrected', () => {
    it('moves the amount from suspense to holds in the payment currency', () => {
      const evidence = evidenceFixture({ rail: RailName.Stablecoin })
      const rail = { suspense: accountIdSchema.parse('suspense_stable'), holds: accountIdSchema.parse('holds_stable') }

      expect(planFixPosting(FixAction.ResendCorrected, evidence, rail)).toStrictEqual({
        reason: LedgerReason.FixResendCorrected,
        entries: [
          { accountId: 'suspense_stable', amount: NEGATIVE_AMOUNT, currency: 'USDC' },
          { accountId: 'holds_stable', amount: AMOUNT, currency: 'USDC' },
        ],
      })
    })
  })

  describe('when the fix moves no money', () => {
    it.each([FixAction.RequestInfo, FixAction.Escalate])('returns nothing for %s', (action) => {
      expect(planFixPosting(action, evidenceFixture(), RAIL_ACCOUNTS)).toBeUndefined()
    })
  })
})

describe('buildResendRequest', () => {
  describe('when the proposal corrects the name', () => {
    it('keeps everything else of the failed payment and points to it', () => {
      const request = buildResendRequest(
        evidenceFixture(),
        resend({ creditorName: 'Robert Smith' }),
        proposalIdSchema.parse('prop-1'),
      )

      expect(request).toStrictEqual({
        idempotencyKey: 'proposal:prop-1:resend',
        rail: 'sepa',
        debitAccountId: 'customer-eur',
        amount: 10_000n,
        currency: 'EUR',
        debtor: { name: 'Ada Lovelace', account: 'DE89370400440532013000' },
        creditor: { name: 'Robert Smith', account: 'FR1420041010050500013M02606' },
        remittanceText: 'Invoice 42',
        resendsPaymentId: 'payment-1',
      })
    })
  })

  describe('when the proposal corrects the account and network', () => {
    it('uses the corrected values', () => {
      const request = buildResendRequest(
        evidenceFixture(),
        resend({ creditorAccount: 'DE00', network: 'base' }),
        proposalIdSchema.parse('prop-2'),
      )

      expect(request.creditor).toStrictEqual({ name: 'Bob Smith', account: 'DE00', network: 'base' })
    })
  })
})
