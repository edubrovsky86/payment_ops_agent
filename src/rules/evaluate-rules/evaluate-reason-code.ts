import { assertNever } from '../../../contract/errors/assert-never'
import { SepaReasonCode, StablecoinReasonCode } from '../../../contract/rails/reason-codes'
import type { RulesOutcome } from './rules-outcome.types'
import { RouteReason, RulesOutcomeType } from './rules-outcome.types'
import { returnToSender } from './return-to-sender'
import { findSettledDuplicate } from './find-settled-duplicate'

import type { ReasonCode } from '../../../contract/rails/reason-codes'
import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'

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
