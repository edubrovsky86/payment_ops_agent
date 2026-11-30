import type { CaseRoute } from '../../cases/caseRoute'
import type { FixAction } from '../../cases/fixAction'
import type { EvidenceBundle } from '../../cases/evidenceBundle'
import type { Proposal } from '../proposal'
import type { PolicyActor, UserActor } from './policyActor'

/** A proposal to check, with its evidence and its author. Parameters must already hold real values, not tokens. */
export interface PolicyRequest {
  readonly proposal: Proposal
  readonly evidence: EvidenceBundle
  readonly proposer: PolicyActor
}

/** A reviewer's attempt to approve an open proposal. */
export interface ApprovalRequest {
  readonly action: FixAction
  readonly route: CaseRoute
  readonly proposer: PolicyActor
  readonly approver: UserActor
}
