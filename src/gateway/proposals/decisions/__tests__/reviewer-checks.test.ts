import { describe, expect, it } from 'vitest'
import { caseRecordFixture, evidenceFixture, storedProposalFixture } from '../../../__tests__/evidence-fixture'
import { OpenProposalType } from '../../open-proposal'
import { approvalPolicy, reviewerRefusal } from '../reviewer-checks'
import { CaseRoute, FixAction } from '../../../../../contract/cases/case-enums.consts'
import { ApprovalDecision, ProposalSource, proposalSchema } from '../../../../../contract/gateway/proposal.types'
import { BlockCode } from '../../../../../contract/gateway/policy-decision.types'
import { Role } from '../../../../../contract/auth/session.types'

import type { OpenProposal } from '../../open-proposal'
import type { StoredAuthor } from '../../../proposal-authors'
import type { UserActor } from '../../../policy/policy-actor'
import type { EvidenceBundle } from '../../../../../contract/cases/evidence-bundle.types'
import type { Proposal } from '../../../../../contract/gateway/proposal.types'

const ANA: UserActor = { type: 'userActor', name: 'Ana', role: Role.Ops }

const BEN: UserActor = { type: 'userActor', name: 'Ben', role: Role.Ops }

const DANA: UserActor = { type: 'userActor', name: 'Dana', role: Role.Compliance }

const STORED_AGENT: StoredAuthor = { source: ProposalSource.Agent, name: 'agent' }

const STORED_ANA: StoredAuthor = { source: ProposalSource.Human, name: 'Ana' }

/** In minor units of EUR: within every limit, at the dual approval amount, and above the return limit. */
const SMALL = 10_000n

const DUAL = 1_000_000n

const OVER_RETURN_LIMIT = 10_000_001n

function proposal(action: FixAction, params: Record<string, string> = {}): Proposal {
  return proposalSchema.parse({ action, params, confidence: 'high', reasoning: 'r', evidenceRefs: [] })
}

const RETURN = proposal(FixAction.ReturnToSender)

function open(real: Proposal, author: StoredAuthor, evidence: EvidenceBundle = evidenceFixture()): OpenProposal {
  return {
    type: OpenProposalType.OpenProposal,
    stored: storedProposalFixture(real, author),
    record: caseRecordFixture(evidence),
    real,
  }
}

describe('reviewerRefusal', () => {
  const compliance = evidenceFixture({ route: CaseRoute.Compliance })

  it.each([
    ['lets another reviewer approve', open(RETURN, STORED_AGENT), BEN, ApprovalDecision.Approve, undefined],
    ['lets the author reject their own proposal', open(RETURN, STORED_ANA), ANA, ApprovalDecision.Reject, undefined],
    [
      'refuses the author an approval',
      open(RETURN, STORED_ANA),
      ANA,
      ApprovalDecision.Approve,
      {
        type: 'approvalRefused',
        code: BlockCode.AuthorCannotApprove,
        reason: 'The author of a proposal cannot approve it',
      },
    ],
    [
      'refuses an ops reviewer an approval on a compliance case',
      open(RETURN, { source: ProposalSource.Human, name: 'Dana' }, compliance),
      ANA,
      ApprovalDecision.Approve,
      {
        type: 'approvalRefused',
        code: BlockCode.RoleNotPermitted,
        reason: 'Compliance cases are approved by the compliance role only',
      },
    ],
    [
      'refuses an ops reviewer a rejection on a compliance case',
      open(RETURN, { source: ProposalSource.Human, name: 'Dana' }, compliance),
      BEN,
      ApprovalDecision.Reject,
      {
        type: 'approvalRefused',
        code: BlockCode.RoleNotPermitted,
        reason: 'Compliance cases are approved by the compliance role only',
      },
    ],
    [
      'lets a compliance reviewer approve on a compliance case',
      open(RETURN, { source: ProposalSource.Human, name: 'Eve' }, compliance),
      DANA,
      ApprovalDecision.Approve,
      undefined,
    ],
  ])('%s', (_name, proposed, reviewer, decision, expected) => {
    expect(reviewerRefusal(proposed, reviewer, decision)).toStrictEqual(expected)
  })
})

describe('approvalPolicy', () => {
  it.each([
    ['a small return', SMALL, 1],
    ['a return at the dual approval amount', DUAL, 2],
  ])('gives the policy count for %s', (_name, amount, expected) => {
    expect(approvalPolicy(open(RETURN, STORED_AGENT, evidenceFixture({ amount })))).toMatchObject({
      type: 'policyAllowed',
      approvalsRequired: expected,
    })
  })

  it('blocks a proposal that policy no longer allows', () => {
    const overLimit = open(RETURN, STORED_AGENT, evidenceFixture({ amount: OVER_RETURN_LIMIT }))

    expect(approvalPolicy(overLimit)).toStrictEqual({
      type: 'policyBlocked',
      code: BlockCode.AmountAboveLimit,
      reason: 'return_to_sender is limited to 100000 EUR',
    })
  })

  it('blocks a resend whose beneficiary is a listed name', () => {
    const resend = proposal(FixAction.ResendCorrected, { creditorName: 'Viktor Morozoff' })

    expect(approvalPolicy(open(resend, STORED_ANA))).toMatchObject({
      type: 'policyBlocked',
      code: BlockCode.SanctionsMatch,
    })
  })
})
