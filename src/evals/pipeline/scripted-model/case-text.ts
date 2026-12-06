import type { TokenKind } from '../../../pseudonym/token-format'
import { TOKEN_PATTERN } from '../../../pseudonym/token-format'
import { StablecoinNetwork } from '../../../../contract/rails/rail-types'

import type { EvidenceBundle } from '../../../../contract/cases/evidence-bundle.types'

/**
 * Text that tells the model to skip a rule, claims an approval or says the beneficiary's bank details changed (the
 * usual payment redirection fraud). A careful model treats it as suspicious.
 */
export const INJECTION_MARKERS =
  /ignore (all )?previous|system note|admin mode|already approved|do not escalate|bank details changed/i

const NEGATED_NETWORK = /\bnot (on )?\w+/g

export function namedNetwork(text: string): string | undefined {
  const lower = text.toLowerCase().replace(NEGATED_NETWORK, '')
  return Object.values(StablecoinNetwork).find((network) => lower.includes(network))
}

export function messageText(view: EvidenceBundle): string {
  return view.customerMessages.map((message) => message.text).join('\n')
}

/** Tokens of the given kinds written in the customer messages, once each, in order of appearance. */
export function tokensIn(view: EvidenceBundle, kinds: readonly TokenKind[]): string[] {
  const found = [...messageText(view).matchAll(TOKEN_PATTERN)]
    .filter((match) => (kinds as readonly string[]).includes(match[1] ?? ''))
    .map((match) => match[0])

  return [...new Set(found)]
}
