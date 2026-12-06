import { describe, expect, it } from 'vitest'
import { caseRecordFixture, evidenceFixture, storedProposalFixture } from '../../__tests__/evidence-fixture'
import { openProposal } from '../open-proposal'
import { ConflictError } from '../../../../contract/errors/app.errors'
import { CaseStatus, FixAction } from '../../../../contract/cases/case-enums.consts'
import { ProposalSource, ProposalStatus, proposalSchema } from '../../../../contract/gateway/proposal.types'

import type { StoredAuthor } from '../../proposal-authors'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

const STORED_AGENT: StoredAuthor = { source: ProposalSource.Agent, name: 'agent' }

function proposal(action: FixAction, params: Record<string, string> = {}): Proposal {
  return proposalSchema.parse({ action, params, confidence: 'high', reasoning: 'r', evidenceRefs: [] })
}

const RETURN = proposal(FixAction.ReturnToSender)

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
