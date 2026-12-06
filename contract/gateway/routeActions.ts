import { z } from 'zod'

import { CaseRoute, FixAction } from '../cases/case.enums'

/**
 * Fixes each route allows (src/gateway/README.md, Fix actions). A compliance case for a regulatory reason (`RR04`, a flagged
 * address) can be returned or asked about; a sanctions match is narrower (`SANCTIONS_HOLD_ACTIONS`). The gateway
 * enforces it; the UI's fixtures derive from it.
 */
export const ALLOWED_ACTIONS_BY_ROUTE: Readonly<Record<CaseRoute, readonly FixAction[]>> = {
  [CaseRoute.Rules]: [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo],
  [CaseRoute.Agent]: [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo, FixAction.Escalate],
  [CaseRoute.Compliance]: [FixAction.ReturnToSender, FixAction.RequestInfo],
}

/**
 * Fixes a sanctions match allows: the funds are held in suspense, and the one exit is a return once compliance has
 * cleared a false positive (two approvals, each with a note). No customer-facing action: `request_info` would tip
 * the customer off. Freezing and reporting a confirmed match are out of scope.
 */
export const SANCTIONS_HOLD_ACTIONS: readonly FixAction[] = [FixAction.ReturnToSender]

/** The fixes a reviewer can propose: every fix but `escalate`, which is the agent's alone. */
export const reviewerActionSchema = z.enum(FixAction).exclude(['Escalate'])
export type ReviewerAction = z.infer<typeof reviewerActionSchema>

/**
 * The fixes a reviewer may propose out of those allowed.
 * @param allowed - the actions policy allows on the case
 * @returns the allowed actions without the agent's
 */
export function reviewerActionsOf(allowed: readonly FixAction[]): ReviewerAction[] {
  return allowed.flatMap((action) => {
    const parsed = reviewerActionSchema.safeParse(action)
    return parsed.success ? [parsed.data] : []
  })
}
