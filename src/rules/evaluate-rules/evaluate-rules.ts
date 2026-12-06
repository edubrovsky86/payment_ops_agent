import { assertNever } from '../../../contract/errors/assert-never'
import { screenPayment } from '../../screening'
import { CaseRoute } from '../../../contract/cases/case-enums.consts'
import { ScreeningResultType } from '../../screening'
import type { RulesOutcome } from './rules-outcome.types'
import { RouteReason, RulesOutcomeType } from './rules-outcome.types'
import { findFailure } from './find-failure'
import { evaluateReasonCode } from './evaluate-reason-code'

import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'

/**
 * Decides a case with the rules table of src/rules/README.md. Pure and deterministic.
 * A case that screening matches, or that is on the compliance route, never gets a rule proposal.
 */
export function evaluateRules(evidence: EvidenceBundle): RulesOutcome {
  if (evidence.route === CaseRoute.Compliance) {
    return { type: RulesOutcomeType.RouteToCompliance, reason: RouteReason.AlreadyCompliance }
  }

  const screening = screenPayment({ debtor: evidence.payment.debtor, creditor: evidence.payment.creditor })

  if (screening.type === ScreeningResultType.ScreeningMatch) {
    return { type: RulesOutcomeType.RouteToCompliance, reason: RouteReason.ScreeningMatch }
  }

  const failure = findFailure(evidence)

  if (failure === undefined) {
    return { type: RulesOutcomeType.RouteToAgent, reason: RouteReason.NoReasonCode }
  }

  return evaluateReasonCode(failure.code, failure.refs, evidence)
}

/** The route of a case: `compliance` when screening or the reason code says so, `rules` when a rule decides, else `agent`. */
export function decideRoute(evidence: EvidenceBundle): CaseRoute {
  const outcome = evaluateRules(evidence)
  switch (outcome.type) {
    case RulesOutcomeType.RuleProposal:
      return CaseRoute.Rules
    case RulesOutcomeType.RouteToAgent:
      return CaseRoute.Agent
    case RulesOutcomeType.RouteToCompliance:
      return CaseRoute.Compliance
    default:
      return assertNever(outcome)
  }
}
