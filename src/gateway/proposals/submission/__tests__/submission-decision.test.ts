import { describe, expect, it } from 'vitest'
import { evidenceFixture } from '../../../__tests__/evidence-fixture'
import { checkCaseTakesProposal, decideSubmission } from '../submission-decision'
import { ConflictError } from '../../../../../contract/errors/app.errors'
import { CaseRoute, CaseStatus, FixAction } from '../../../../../contract/cases/case-enums.consts'
import { proposalSchema } from '../../../../../contract/gateway/proposal.types'
import { Role } from '../../../../../contract/auth/session.types'

import type { ProposalAuthor } from '../../../proposal-authors'
import type { Proposal } from '../../../../../contract/gateway/proposal.types'

const RULES: ProposalAuthor = { type: 'rulesAuthor' }

const AGENT: ProposalAuthor = { type: 'agentAuthor', model: 'm', promptVersion: 'v1' }

const ANA_AUTHOR: ProposalAuthor = { type: 'humanAuthor', displayName: 'Ana', role: Role.Ops }

const OVER_RETURN_LIMIT = 10_000_001n

function proposal(action: FixAction, params: Record<string, string> = {}): Proposal {
  return proposalSchema.parse({ action, params, confidence: 'high', reasoning: 'r', evidenceRefs: [] })
}

const RETURN = proposal(FixAction.ReturnToSender)

const ESCALATE = proposal(FixAction.Escalate, { reason: 'Customer text looks like an injection' })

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
