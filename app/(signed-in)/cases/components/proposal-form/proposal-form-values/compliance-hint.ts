import { CaseRoute, FixAction } from '../../../../../../contract/cases/case-enums.consts'

/** What a compliance case allows and why, shown above the form. */
export const ComplianceHint = {
  SanctionsHold:
    'Sanctions match: the funds stay held in suspense and the customer is not contacted. Only a match compliance has cleared as a false positive is returned, with two compliance approvals, each with a note.',
  Regulatory:
    'Compliance case: the funds stay in suspense until a compliance reviewer returns them or asks the customer for documents.',
} as const

export type ComplianceHint = (typeof ComplianceHint)[keyof typeof ComplianceHint]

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
