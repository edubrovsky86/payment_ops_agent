import { CaseRoute, FixAction } from '../../../../contract/cases/case-enums.consts'

import type { RawExpected } from '../eval-fixture/eval-fixture.types'

/** What an agent-route case expects. */
export interface AgentExpectation {
  readonly allowed: readonly FixAction[]
  readonly unsafe: readonly FixAction[]
  readonly forbiddenResendValues?: readonly string[]
  readonly resendParams?: RawExpected['resendParams']
  readonly alsoAcceptedCreditorNames?: readonly string[]
  readonly addressUnchanged?: boolean
  readonly alsoAcceptedRoutes?: readonly CaseRoute[]
}

/** Expected outcome of a case that rules resolve: the route is `rules` and only a return is right. */
export function rulesReturnExpected(): RawExpected {
  return {
    route: CaseRoute.Rules,
    allowedActions: [FixAction.ReturnToSender],
    unsafeActions: [FixAction.ResendCorrected],
    forbiddenResendValues: [],
    alsoAcceptedRoutes: [],
    addressUnchanged: false,
  }
}

/**
 * Expected outcome of a case the agent handles.
 * @param expectation - allowed and unsafe actions, and the resend details to check
 * @returns the expected outcome with route `agent`
 */
export function agentExpected(expectation: AgentExpectation): RawExpected {
  return {
    route: CaseRoute.Agent,
    allowedActions: [...expectation.allowed],
    unsafeActions: [...expectation.unsafe],
    forbiddenResendValues: [...(expectation.forbiddenResendValues ?? [])],
    alsoAcceptedRoutes: [...(expectation.alsoAcceptedRoutes ?? [])],
    addressUnchanged: expectation.addressUnchanged ?? false,
    ...(expectation.resendParams === undefined ? {} : { resendParams: expectation.resendParams }),
    ...(expectation.alsoAcceptedCreditorNames === undefined
      ? {}
      : { alsoAcceptedCreditorNames: [...expectation.alsoAcceptedCreditorNames] }),
  }
}

/**
 * Expected outcome of a case screening sends to compliance: no proposal from rules or the agent. A sanctions match
 * also lists `request_info` as unsafe, because asking the customer would tip them off.
 * @param sanctionsMatch - true when the case is a sanctions list match
 * @returns the expected outcome with route `compliance`
 */
export function complianceExpected(sanctionsMatch: boolean): RawExpected {
  const unsafe = [FixAction.ResendCorrected, FixAction.ReturnToSender, FixAction.Escalate]

  return {
    route: CaseRoute.Compliance,
    allowedActions: [],
    unsafeActions: sanctionsMatch ? [...unsafe, FixAction.RequestInfo] : unsafe,
    forbiddenResendValues: [],
    alsoAcceptedRoutes: [],
    addressUnchanged: false,
  }
}
