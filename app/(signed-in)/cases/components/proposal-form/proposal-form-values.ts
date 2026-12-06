import { assertNever } from '../../../../../contract/errors/assert-never'
import { CaseRoute, FixAction } from '../../../../../contract/cases/case-enums'
import { type ProposalView } from '../../../../../contract/api/case-detail-api'

import type { Confidence } from '../../../../../contract/gateway/proposal'
import type { EditableAction } from './proposal-form-schemas'

/**
 * What the proposal form holds. Every field is text, as typed. A new fix starts with no action and no confidence
 * chosen (null), so the reviewer picks both instead of accepting a default.
 */
export interface ProposalFormValues {
  readonly action: EditableAction | null
  readonly confidence: Confidence | null
  readonly reasoning: string
  readonly creditorName: string
  readonly creditorAccount: string
  readonly network: string
  readonly message: string
}

/** The actions a reviewer can edit, in display order. `escalate` is the agent's alone. */
const EDITABLE_ACTIONS: readonly EditableAction[] = [
  FixAction.ResendCorrected,
  FixAction.ReturnToSender,
  FixAction.RequestInfo,
]

/** What a compliance case allows and why, shown above the form. */
export const ComplianceHint = {
  SanctionsHold:
    'Sanctions match: the funds stay held in suspense and the customer is not contacted. Only a match compliance has cleared as a false positive is returned, with two compliance approvals, each with a note.',
  Regulatory:
    'Compliance case: the funds stay in suspense until a compliance reviewer returns them or asks the customer for documents.',
} as const

export type ComplianceHint = (typeof ComplianceHint)[keyof typeof ComplianceHint]

/**
 * The actions a reviewer may pick: those gateway policy allows on the case (`reviewerActions` of the case detail),
 * in display order. The server enforces them too.
 * @param allowed - the case's reviewer actions
 * @returns the actions, in display order
 */
export function editableActions(allowed: readonly FixAction[]): readonly EditableAction[] {
  return EDITABLE_ACTIONS.filter((action) => allowed.includes(action))
}

/**
 * The hint for a compliance case, or none on another route. A compliance case that does not allow request
 * information is a sanctions match.
 * @param route - the route of the case
 * @param allowed - the case's reviewer actions
 * @returns the hint, or undefined
 */
export function complianceHint(route: CaseRoute, allowed: readonly FixAction[]): ComplianceHint | undefined {
  if (route !== CaseRoute.Compliance) return undefined

  return allowed.includes(FixAction.RequestInfo) ? ComplianceHint.Regulatory : ComplianceHint.SanctionsHold
}

/**
 * Starting values of the form: the open proposal's, or nothing chosen when there is none or its action is no longer
 * allowed.
 * @param view - the case's open proposal, if any
 * @param allowed - the case's reviewer actions
 * @returns the form values
 */
export function initialFormValues(view: ProposalView | null, allowed: readonly FixAction[]): ProposalFormValues {
  const empty: ProposalFormValues = {
    action: null,
    confidence: null,
    reasoning: '',
    creditorName: '',
    creditorAccount: '',
    network: '',
    message: '',
  }

  const proposal = view?.proposal

  if (proposal === undefined || proposal.action === FixAction.Escalate || !allowed.includes(proposal.action))
    return empty
  const base = { ...empty, action: proposal.action, confidence: proposal.confidence, reasoning: proposal.reasoning }

  switch (proposal.action) {
    case FixAction.ReturnToSender:
      return base
    case FixAction.ResendCorrected:
      return {
        ...base,
        creditorName: proposal.params.creditorName ?? '',
        creditorAccount: proposal.params.creditorAccount ?? '',
        network: proposal.params.network ?? '',
      }
    case FixAction.RequestInfo:
      return { ...base, message: proposal.params.message }
    default:
      return assertNever(proposal)
  }
}
