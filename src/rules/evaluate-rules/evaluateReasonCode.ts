import { assertNever } from '../../../contract/errors/assertNever'
import { SepaReasonCode, StablecoinReasonCode } from '../../../contract/rails/reasonCodes'
import type { RulesOutcome } from './rulesOutcome.types'
import { RouteReason, RulesOutcomeType } from './rulesOutcome.types'
import { returnToSender } from './returnToSender'
import { findSettledDuplicate } from './findSettledDuplicate'

import type { ReasonCode } from '../../../contract/rails/reasonCodes'
import type { EvidenceBundle } from '../../../contract/cases/evidenceBundle.types'

export function evaluateReasonCode(code: ReasonCode, refs: readonly string[], evidence: EvidenceBundle): RulesOutcome {
  switch (code) {
    case SepaReasonCode.ClosedAccount:
    case SepaReasonCode.InsufficientFunds:
    case SepaReasonCode.TimeoutAtCreditorAgent:
    case StablecoinReasonCode.Unconfirmed:
      return returnToSender(code, refs)
    case SepaReasonCode.DuplicatePayment: {
      const original = findSettledDuplicate(evidence)
      if (original === undefined)
        return { type: RulesOutcomeType.RouteToAgent, reason: RouteReason.DuplicateNotConfirmed }

      return returnToSender(code, [...refs, `payment:${original.id}`])
    }
    case SepaReasonCode.IncorrectAccountNumber:
    case SepaReasonCode.NameMismatch:
    case SepaReasonCode.ReasonNotSpecified:
    case SepaReasonCode.NarrativeReason:
    case StablecoinReasonCode.WrongNetwork:
      return { type: RulesOutcomeType.RouteToAgent, reason: RouteReason.NoRuleForReasonCode }
    case SepaReasonCode.RegulatoryReason:
    case StablecoinReasonCode.AddressFlagged:
      return { type: RulesOutcomeType.RouteToCompliance, reason: RouteReason.ComplianceReasonCode }
    default:
      return assertNever(code)
  }
}
