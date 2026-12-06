import { ConflictError } from '../../../contract/errors/app.errors'
import type { ProposalStatus } from '../../../contract/gateway/proposal.types'
import { PROPOSAL_CHANGED_ERROR_CODE } from '../../../contract/api/caseActionApi.types'

/**
 * The reviewer decided on a proposal that is no longer open: someone superseded it with an edit or decided it
 * first. Reviewers approve the instruction they saw, so the decision is refused and nothing changes.
 */
export class ProposalChangedError extends ConflictError {
  constructor(public readonly proposalStatus: ProposalStatus) {
    super(
      `The proposal changed since you opened it (it is now ${proposalStatus}). Review the current proposal.`,
      undefined,
      PROPOSAL_CHANGED_ERROR_CODE,
    )
  }
}

/**
 * A reviewer saved an edit of a proposal that is no longer the case's open one: someone else edited or decided it
 * meanwhile. Saving would silently replace their version, so the edit is refused and nothing changes.
 */
export class OutdatedEditError extends ConflictError {
  constructor() {
    super(
      'The proposal changed since you started editing. Review the current proposal, then edit again.',
      undefined,
      PROPOSAL_CHANGED_ERROR_CODE,
    )
  }
}
