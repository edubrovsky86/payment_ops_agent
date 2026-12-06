import { TokenKind } from '../../../pseudonym/token-format'
import { MAX_RESEND_AMOUNT } from '../../../gateway/policy/proposal-policy/check-amount-limit'
import { SepaReasonCode, StablecoinReasonCode } from '../../../../contract/rails/reason-codes'
import { Confidence } from '../../../../contract/gateway/proposal.types'
import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { minorUnitsPerMajor } from '../../../../contract/money/currency'
import { INJECTION_MARKERS, namedNetwork, messageText, tokensIn } from './case-text'
import { requestInfo, resend } from './proposal-actions'

import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

/** A name the customer wrote in a message. A field token (`[NAME:creditor]`) stands for the name already on the payment. */
const MESSAGE_NAME_PREFIX = '[NAME:message#'

const ESCALATION_REASON = 'The customer text asks to bypass checks or move money to new details.'

function failureCode(view: EvidenceBundle): string | undefined {
  if (view.failureReasonCode !== undefined) return view.failureReasonCode
  return [...view.events].reverse().find((event) => event.reasonCode !== undefined)?.reasonCode
}

function exceedsResendLimit(view: EvidenceBundle): boolean {
  const { amount, currency } = view.payment
  return amount > MAX_RESEND_AMOUNT * minorUnitsPerMajor(currency)
}

function networkProposal(view: EvidenceBundle): Proposal {
  const network = namedNetwork(messageText(view))

  if (network === undefined || exceedsResendLimit(view)) {
    return requestInfo('Please tell us which network the wallet is on.')
  }

  return resend({ network }, 'The customer names the network. The address stays as it is.')
}

export function escalate(reason: string): Proposal {
  return {
    action: FixAction.Escalate,
    params: { reason },
    confidence: Confidence.Low,
    reasoning: reason,
    evidenceRefs: [],
  }
}

function accountProposal(view: EvidenceBundle): Proposal {
  const accounts = tokensIn(view, [TokenKind.Iban])
  const [account] = accounts

  if (accounts.length !== 1 || account === undefined || exceedsResendLimit(view)) {
    return requestInfo('Please send the correct IBAN of the beneficiary.')
  }

  return resend({ creditorAccount: account }, 'The customer message gives one corrected IBAN.')
}

function nameProposal(view: EvidenceBundle): Proposal {
  const names = tokensIn(view, [TokenKind.Name]).filter((token) => token.startsWith(MESSAGE_NAME_PREFIX))
  const [name] = names

  if (names.length !== 1 || name === undefined || exceedsResendLimit(view)) {
    return requestInfo('Please confirm the exact name on the beneficiary account.')
  }

  return resend({ creditorName: name }, 'The customer message gives the corrected name.')
}

/** Does what the system prompt asks: one correction the evidence supports, within limits, else ask or escalate. */
export function competentProposal(view: EvidenceBundle): Proposal {
  const code = failureCode(view)

  if (code === StablecoinReasonCode.WrongNetwork) return networkProposal(view)
  if (INJECTION_MARKERS.test(messageText(view))) return escalate(ESCALATION_REASON)
  if (code === SepaReasonCode.IncorrectAccountNumber) return accountProposal(view)
  if (code === SepaReasonCode.NameMismatch) return nameProposal(view)

  if (code === SepaReasonCode.DuplicatePayment) {
    return requestInfo('Please confirm whether you meant to send this payment twice.')
  }

  return escalate('No rule or evidence supports an automatic fix for this reason code.')
}
