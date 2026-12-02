import { describe, expect, it } from 'vitest'

import { CaseRoute, CaseStatus, FixAction } from '../../../../contract/cases/caseEnums'
import { Confidence, ProposalSource } from '../../../../contract/gateway/proposal'
import { PaymentEventType } from '../../../../contract/payments/payment'
import { railEventIdSchema } from '../../../../contract/ids/entityIds'
import { SepaReasonCode } from '../../../../contract/rails/reasonCodes'
import { buildCaseDetail, RETURN_TO_SENDER } from '../components/caseDetailData'
import { caseLede, caseTimeline, screeningText, whyHeading, withAPersonText } from '../caseNarrative'
import {
  approvalsSentence,
  approveLabel,
  customerMessage,
  fixChanges,
  decisionMessage,
  fixTitle,
  postingLines,
  proposedBy,
  ReviewOutcome,
} from '../decisionSummary'

import type { ProposalView } from '../../../../contract/api'

const detail = buildCaseDetail()
const view = detail.proposal!

function withView(changes: Partial<ProposalView>): ProposalView {
  return { ...view, ...changes }
}

describe('the decision panel wording', () => {
  it('states each fix as a sentence about the money and the people', () => {
    expect(fixTitle(RETURN_TO_SENDER, detail.evidence)).toBe('Return 310.50 EUR to Acme GmbH')
    expect(
      fixTitle(
        { ...RETURN_TO_SENDER, action: FixAction.ResendCorrected, params: { creditorName: 'Jane Smith' } },
        detail.evidence,
      ),
    ).toBe('Resend 310.50 EUR to Jane Smith')
    expect(
      fixTitle(
        { ...RETURN_TO_SENDER, action: FixAction.RequestInfo, params: { message: 'Which IBAN?' } },
        detail.evidence,
      ),
    ).toBe('Ask Acme GmbH for details')
  })

  it('names the approve button after the fix', () => {
    expect(approveLabel(FixAction.ReturnToSender)).toBe('Approve return')
    expect(approveLabel(FixAction.ResendCorrected)).toBe('Approve resend')
  })

  it('shows what a resend changes beside what it replaces, and nothing for other fixes', () => {
    const resend = {
      ...RETURN_TO_SENDER,
      action: FixAction.ResendCorrected,
      params: { creditorAccount: 'FR7630006000011234567890189', network: 'base' },
    } as const

    expect(fixChanges(resend, detail.evidence)).toStrictEqual([
      {
        label: 'Account',
        value: 'FR7630006000011234567890189',
        was: detail.evidence.payment.creditor.account,
        isAccount: true,
      },
      { label: 'Network', value: 'base', was: null, isAccount: false },
    ])
    expect(fixChanges(RETURN_TO_SENDER, detail.evidence)).toStrictEqual([])
  })

  it('quotes the message a request for information sends', () => {
    expect(
      customerMessage({ ...RETURN_TO_SENDER, action: FixAction.RequestInfo, params: { message: 'Which IBAN?' } }),
    ).toBe('Which IBAN?')
    expect(customerMessage(RETURN_TO_SENDER)).toBeNull()
  })

  it('says who proposed the fix', () => {
    expect(proposedBy(withView({ source: ProposalSource.Rules }))).toBe('Proposed by the rules, high confidence')
    expect(proposedBy(withView({ source: ProposalSource.Agent, model: 'claude-haiku-5-5', promptVersion: 'v4' }))).toBe(
      'Proposed by the agent (claude-haiku-5-5, prompt v4), high confidence',
    )
    expect(proposedBy(withView({ source: ProposalSource.Human, author: 'Ana' }))).toBe(
      'Proposed by Ana, high confidence',
    )
  })

  it('shows what leaves and what enters, by account name and without signs', () => {
    expect(postingLines(detail.ledgerPreview!, detail.evidence)).toStrictEqual([
      { direction: 'leaves', account: 'SEPA suspense', amount: 31_050n, currency: 'EUR' },
      { direction: 'enters', account: 'Acme GmbH', amount: 31_050n, currency: 'EUR' },
    ])
  })

  describe('approvals', () => {
    const context = { route: CaseRoute.Rules, viewer: 'Rhea', viewerMayApprove: true }

    it('asks for one approval plainly', () => {
      expect(approvalsSentence({ ...context, view })).toBe('One operations specialist must approve this return.')
    })

    it('says the reader would be the first of two, only when they may approve', () => {
      const two = withView({ approvalsRequired: 2 })

      expect(approvalsSentence({ ...context, view: two })).toBe(
        'Two operations specialists must approve this return. You would be the first.',
      )
      expect(approvalsSentence({ ...context, view: two, viewerMayApprove: false })).toBe(
        'Two operations specialists must approve this return.',
      )
    })

    it('names who approved and what is left, ignoring rejections', () => {
      const approvals: ProposalView['approvals'] = [
        { reviewer: 'Ana', decision: 'approve', note: null, at: '2026-12-01T10:00:00.000Z' },
        { reviewer: 'Ben', decision: 'reject', note: 'no', at: '2026-12-01T10:01:00.000Z' },
      ]
      const half = withView({ approvalsRequired: 2, approvals })

      expect(approvalsSentence({ ...context, view: half })).toBe(
        'Ana approved. One more operations specialist must approve it.',
      )
      expect(approvalsSentence({ ...context, view: half, viewer: 'Ana' })).toBe(
        'You approved. One more operations specialist must approve it.',
      )
    })

    it('speaks of compliance specialists on the compliance route', () => {
      expect(approvalsSentence({ ...context, route: CaseRoute.Compliance, view })).toBe(
        'One compliance specialist must approve this return.',
      )
    })
  })

  it('confirms a decision with the words of its button', () => {
    const closed = buildCaseDetail({ status: CaseStatus.Closed })
    const waiting = buildCaseDetail({ status: CaseStatus.NeedsReview })

    expect(decisionMessage(ReviewOutcome.Approved, FixAction.ReturnToSender, closed)).toBe(
      'Return approved and carried out.',
    )
    // After the first of two approvals, the case comes back with that approval in it.
    const halfway = buildCaseDetail({
      status: CaseStatus.NeedsReview,
      approvalsRequired: 2,
      approvals: [{ reviewer: 'Rhea', decision: 'approve', note: null, at: '2026-12-01T10:00:00.000Z' }],
    })

    expect(decisionMessage(ReviewOutcome.Approved, FixAction.ReturnToSender, halfway)).toBe(
      'Your approval is recorded. One more is needed.',
    )
    expect(decisionMessage(ReviewOutcome.Approved, FixAction.ResendCorrected, closed)).toBe('Resend approved and sent.')
    expect(
      decisionMessage(
        ReviewOutcome.Approved,
        FixAction.RequestInfo,
        buildCaseDetail({ status: CaseStatus.AwaitingInfo }),
      ),
    ).toBe("Request approved. The case waits for the customer's reply.")
    expect(decisionMessage(ReviewOutcome.Rejected, FixAction.ResendCorrected, waiting)).toBe(
      'Resend rejected. The case is escalated so someone can choose a different fix.',
    )
  })
})

describe('the case page wording', () => {
  it('words a sanctions match by party, what matched, how close, and the list', () => {
    const match = {
      party: 'creditor',
      basis: 'name',
      listedName: 'Viktor Andreyevich Morozov',
      program: 'SAMPLE-RUSSIA',
      matchedOn: 'Viktor Morozoff',
      score: 0.926,
    } as const

    expect(screeningText(match)).toBe(
      'The beneficiary\'s name "Viktor Morozoff" is 93% similar to "Viktor Andreyevich Morozov" on the SAMPLE-RUSSIA list.',
    )
    expect(screeningText({ ...match, party: 'debtor', basis: 'walletAddress', matchedOn: '0xBAD', score: 1 })).toBe(
      'The sender\'s wallet address "0xBAD" is 100% similar to "Viktor Andreyevich Morozov" on the SAMPLE-RUSSIA list.',
    )
  })

  it('opens with what happened to the payment and why', () => {
    expect(caseLede(detail.summary, detail.evidence)).toBe(
      'SEPA payment of 310.50 EUR was refused on 2026-03-02 10:00 UTC. Account closed (AC04).',
    )
  })

  it('heads the reasoning by fix', () => {
    expect(whyHeading(FixAction.ReturnToSender)).toBe('Why the money should go back')
  })

  it('lists the payment events in the order recorded, then the case history, in plain words', () => {
    const evidence = {
      ...detail.evidence,
      events: [
        {
          id: railEventIdSchema.parse('e1'),
          type: PaymentEventType.Submitted,
          occurredAt: '2026-03-02T10:01:00.000Z',
        },
        {
          id: railEventIdSchema.parse('e2'),
          type: PaymentEventType.Failed,
          occurredAt: '2026-03-02T10:01:00.000Z',
          reasonCode: SepaReasonCode.ClosedAccount,
        },
      ],
      caseHistory: [{ at: '2026-03-02T10:03:00.000Z', description: 'Case opened on route rules' }],
    }

    expect(caseTimeline(evidence)).toStrictEqual([
      { key: 'event-e1', at: '2026-03-02T10:01:00.000Z', text: 'Sent to SEPA' },
      { key: 'event-e2', at: '2026-03-02T10:01:00.000Z', text: 'Refused by the receiving side: Account closed (AC04)' },
      { key: 'history-0', at: '2026-03-02T10:03:00.000Z', text: 'Case opened on route rules' },
    ])
  })

  it('says why a case without a fix to approve is with a person', () => {
    const escalated = buildCaseDetail({ status: CaseStatus.Escalated, route: CaseRoute.Agent, proposal: null })
    const compliance = buildCaseDetail({ status: CaseStatus.Escalated, route: CaseRoute.Compliance, proposal: null })

    expect(withAPersonText(escalated.summary, escalated.evidence, null)).toBe(
      "The agent didn't propose a fix, so an operations specialist chooses one.",
    )
    expect(withAPersonText(compliance.summary, compliance.evidence, null)).toMatch(
      /^The payment was stopped for a compliance reason/,
    )
    expect(
      withAPersonText(compliance.summary, compliance.evidence, {
        party: 'creditor',
        basis: 'name',
        listedName: 'Viktor Morozov',
        program: 'SAMPLE-RUSSIA',
        matchedOn: 'Viktor A. Morozoff',
        score: 0.93,
      }),
    ).toMatch(/^Sanctions screening matched this payment/)
    expect(withAPersonText(detail.summary, { ...detail.evidence, sanctionsHold: true }, null)).toMatch(
      /^A proposed resend matched the sanctions list/,
    )
  })
})

describe('the confidence of a proposal stays out of these sentences', () => {
  it('does not depend on confidence', () => {
    expect(fixTitle({ ...RETURN_TO_SENDER, confidence: Confidence.Low }, detail.evidence)).toBe(
      'Return 310.50 EUR to Acme GmbH',
    )
  })
})
