import { describe, expect, it } from 'vitest'

import { caseRecordFixture, evidenceFixture, storedProposalFixture } from '../../__tests__/evidenceFixture'
import {
  checkCaseTakesProposal,
  decideSubmission,
  openProposal,
  approvalPolicy,
  heldForSanctions,
  reviewerRefusal,
  GatewayDecisionType,
} from '../gatewayDecisions'
import { ConflictError } from '../../../../contract/errors/appErrors'
import { CaseRoute, CaseStatus, FixAction } from '../../../../contract/cases/caseEnums'
import { ApprovalDecision, ProposalSource, ProposalStatus, proposalSchema } from '../../../../contract/gateway/proposal'
import { BlockCode } from '../../../../contract/gateway/policyDecision'
import { Role } from '../../../../contract/auth/session'

import type { OpenProposal } from '../gatewayDecisions'
import type { ProposalAuthor, StoredAuthor } from '../../proposalAuthors'
import type { UserActor } from '../../policy'
import type { EvidenceBundle } from '../../../../contract/cases/evidenceBundle'
import type { Proposal } from '../../../../contract/gateway/proposal'

const RULES: ProposalAuthor = { type: 'rulesAuthor' }
const AGENT: ProposalAuthor = { type: 'agentAuthor', model: 'm', promptVersion: 'v1' }
const ANA_AUTHOR: ProposalAuthor = { type: 'humanAuthor', displayName: 'Ana', role: Role.Ops }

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
const ESCALATE = proposal(FixAction.Escalate, { reason: 'Customer text looks like an injection' })

function open(real: Proposal, author: StoredAuthor, evidence: EvidenceBundle = evidenceFixture()): OpenProposal {
  return {
    type: GatewayDecisionType.OpenProposal,
    stored: storedProposalFixture(real, author),
    record: caseRecordFixture(evidence),
    real,
  }
}

describe('checkCaseTakesProposal', () => {
  it.each([
    [ANA_AUTHOR, CaseStatus.NeedsReview],
    [ANA_AUTHOR, CaseStatus.Escalated],
    [RULES, CaseStatus.Processing],
    [AGENT, CaseStatus.Processing],
  ])('lets %j propose on a %s case', (author, status) => {
    expect(() => checkCaseTakesProposal(author, status)).not.toThrow()
  })

  it.each([
    [ANA_AUTHOR, CaseStatus.Processing, 'A processing case does not take a proposal from Ana'],
    [ANA_AUTHOR, CaseStatus.Closed, 'A closed case does not take a proposal from Ana'],
    [RULES, CaseStatus.NeedsReview, 'A needs_review case does not take a proposal from rules'],
    [AGENT, CaseStatus.Escalated, 'A escalated case does not take a proposal from agent'],
  ])('refuses %j on a %s case', (author, status, message) => {
    expect(() => checkCaseTakesProposal(author, status)).toThrow(new ConflictError(message))
  })
})

describe('decideSubmission', () => {
  it.each([
    [
      'stores an allowed rules proposal with its approval count',
      RETURN,
      RULES,
      evidenceFixture({ route: CaseRoute.Rules }),
      {
        type: 'submissionAccepted',
        policy: { type: 'policyAllowed', approvalsRequired: 1, reason: 'Within limit' },
      },
    ],
    [
      'stores an agent resend after restoring its tokens, with two approvals for a new beneficiary',
      proposal(FixAction.ResendCorrected, { creditorName: '[NAME:creditor]' }),
      AGENT,
      evidenceFixture(),
      {
        type: 'submissionAccepted',
        policy: {
          type: 'policyAllowed',
          approvalsRequired: 2,
          reason: 'Resend to a beneficiary never paid successfully before',
        },
      },
    ],
    [
      'escalates the case on an allowed agent escalate',
      ESCALATE,
      AGENT,
      evidenceFixture(),
      { type: 'submissionEscalated', reason: 'Customer text looks like an injection' },
    ],
    [
      'blocks a rules proposal over the limit and escalates the case',
      RETURN,
      RULES,
      evidenceFixture({ route: CaseRoute.Rules, amount: OVER_RETURN_LIMIT }),
      {
        type: 'submissionBlocked',
        reason: 'return_to_sender is limited to 100000 EUR',
        escalatesCase: true,
        holdsForCompliance: false,
      },
    ],
    [
      'blocks a reviewer proposal over the limit and leaves the case where it is',
      RETURN,
      ANA_AUTHOR,
      evidenceFixture({ amount: OVER_RETURN_LIMIT }),
      {
        type: 'submissionBlocked',
        reason: 'return_to_sender is limited to 100000 EUR',
        escalatesCase: false,
        holdsForCompliance: false,
      },
    ],
    [
      'blocks a reviewer escalate',
      ESCALATE,
      ANA_AUTHOR,
      evidenceFixture(),
      {
        type: 'submissionBlocked',
        reason: 'Only the agent can escalate',
        escalatesCase: false,
        holdsForCompliance: false,
      },
    ],
    [
      'blocks an agent resend with a raw value before policy runs',
      proposal(FixAction.ResendCorrected, { creditorAccount: 'DE89370400440532013000' }),
      AGENT,
      evidenceFixture(),
      {
        type: 'submissionBlocked',
        reason: 'Agent parameter creditorAccount must be a token',
        escalatesCase: true,
        holdsForCompliance: false,
      },
    ],
  ])('%s', (_name, submitted, author, evidence, expected) => {
    expect(decideSubmission(submitted, author, evidence)).toStrictEqual(expected)
  })
})

describe('openProposal', () => {
  const evidence = evidenceFixture()

  it('gives an open proposal of a needs_review case its real values', () => {
    const stored = storedProposalFixture(
      proposal(FixAction.ResendCorrected, { creditorName: '[NAME:creditor]' }),
      STORED_AGENT,
    )
    const record = caseRecordFixture(evidence)

    expect(openProposal(stored, record)).toStrictEqual({
      type: 'openProposal',
      stored,
      record,
      real: proposal(FixAction.ResendCorrected, { creditorName: 'Bob Smith' }),
    })
  })

  it('reports a stored token that no longer resolves', () => {
    const stored = storedProposalFixture(
      proposal(FixAction.ResendCorrected, { creditorAccount: '[IBAN:nobody]' }),
      STORED_AGENT,
    )

    expect(openProposal(stored, caseRecordFixture(evidence))).toMatchObject({ type: 'detokenizeFailure' })
  })

  it.each([ProposalStatus.Approved, ProposalStatus.Rejected, ProposalStatus.Superseded])(
    'refuses a %s proposal as changed, with status 409',
    (proposalStatus) => {
      const stored = storedProposalFixture(RETURN, STORED_AGENT, proposalStatus)

      expect(() => openProposal(stored, caseRecordFixture(evidence))).toThrow(
        expect.objectContaining({
          name: 'ProposalChangedError',
          status: 409,
          code: 'proposal_changed',
          proposalStatus,
          message: `The proposal changed since you opened it (it is now ${proposalStatus}). Review the current proposal.`,
        }),
      )
    },
  )

  it.each([
    [CaseStatus.Escalated, 'The case is escalated'],
    [CaseStatus.Closed, 'The case is closed'],
  ])('refuses an open proposal on a %s case', (caseStatus, message) => {
    const stored = storedProposalFixture(RETURN, STORED_AGENT)

    expect(() => openProposal(stored, caseRecordFixture(evidence, caseStatus))).toThrow(new ConflictError(message))
  })
})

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

describe('decideSubmission for a resend to a listed name', () => {
  it('blocks it and holds the case for compliance, without naming the list entry', () => {
    const resend = proposal(FixAction.ResendCorrected, { creditorName: 'Viktor Morozoff' })

    expect(decideSubmission(resend, ANA_AUTHOR, evidenceFixture())).toStrictEqual({
      type: 'submissionBlocked',
      reason: "Sanctions screening matched the resend's creditor: the case is held for compliance",
      escalatesCase: false,
      holdsForCompliance: true,
    })
  })
})

describe('heldForSanctions', () => {
  it('moves the evidence to compliance and marks the hold', () => {
    const evidence = evidenceFixture()

    expect(heldForSanctions(evidence)).toStrictEqual({ ...evidence, route: CaseRoute.Compliance, sanctionsHold: true })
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
