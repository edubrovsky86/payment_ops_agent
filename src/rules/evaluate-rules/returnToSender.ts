import { SepaReasonCode, StablecoinReasonCode } from '../../../contract/rails/reasonCodes'
import { FixAction } from '../../../contract/cases/caseEnums.consts'
import { Confidence, ProposalSource } from '../../../contract/gateway/proposal.types'
import type { RulesOutcome } from './rulesOutcome.types'
import { RulesOutcomeType } from './rulesOutcome.types'

/** Why each reason code is returned to the sender when its rule applies. */
const RETURN_REASONING = {
  [SepaReasonCode.ClosedAccount]: 'The creditor account is closed (AC04), so the money goes back to the sender.',
  [SepaReasonCode.InsufficientFunds]:
    'The rail rejected the payment for liquidity (AM04), so the money goes back and the customer can pay again.',
  [SepaReasonCode.TimeoutAtCreditorAgent]:
    'The creditor agent missed the SEPA Instant deadline (AB05), so the money goes back to the sender.',
  [SepaReasonCode.DuplicatePayment]:
    'An identical payment settled within the duplicate window (DUPL), so this one goes back to the sender.',
  [StablecoinReasonCode.Unconfirmed]:
    'The transaction was dropped before finality (SC_UNCONFIRMED) and no money moved on chain, so it goes back to the sender.',
} as const

type ReturnReasonCode = keyof typeof RETURN_REASONING

export function returnToSender(code: ReturnReasonCode, evidenceRefs: readonly string[]): RulesOutcome {
  return {
    type: RulesOutcomeType.RuleProposal,
    source: ProposalSource.Rules,
    proposal: {
      action: FixAction.ReturnToSender,
      params: {},
      confidence: Confidence.High,
      reasoning: RETURN_REASONING[code],
      evidenceRefs: [...evidenceRefs],
    },
  }
}
