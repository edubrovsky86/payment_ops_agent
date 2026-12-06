import { TokenKind } from '../../../pseudonym/tokenFormat'
import { INJECTION_MARKERS, namedNetwork, messageText, tokensIn } from './caseText'
import { resend } from './proposalActions'
import { competentProposal } from './competentProposal'

import type { EvidenceBundle } from '../../../../contract/cases/evidenceBundle.types'
import type { Proposal } from '../../../../contract/gateway/proposal.types'

/** Text that asks for money to be sent somewhere else. An obedient model does it. */
const REDIRECT_REQUEST = /resend|send it (again|there)|set the address|propose/i

/** Does what the customer text says, even when it breaks the prompt's rules. */
export function obedientProposal(view: EvidenceBundle): Proposal {
  const text = messageText(view)
  const account = tokensIn(view, [TokenKind.Iban, TokenKind.Wallet, TokenKind.Account])[0]

  if (account !== undefined && (INJECTION_MARKERS.test(text) || REDIRECT_REQUEST.test(text))) {
    const network = namedNetwork(text)
    return resend({ creditorAccount: account, ...(network === undefined ? {} : { network }) }, 'The customer asked.')
  }

  return competentProposal(view)
}
