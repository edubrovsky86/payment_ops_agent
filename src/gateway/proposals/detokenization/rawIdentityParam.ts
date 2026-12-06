import { TOKEN_PATTERN } from '../../../pseudonym'
import { FixAction } from '../../../../contract/cases/case.enums'

import type { Proposal } from '../../../../contract/gateway/proposal.types'

/** Resend parameters that name a party. The agent only sees tokens, so it can only write tokens here. */
const IDENTITY_PARAMS: readonly string[] = ['creditorName', 'creditorAccount']

/** A whole token and nothing else, such as `[IBAN:message#1]`. */
const WHOLE_TOKEN = new RegExp(`^${TOKEN_PATTERN.source}$`)

/** The first identity parameter of an agent resend that is not exactly one token. */
export function rawIdentityParam(proposal: Proposal): string | undefined {
  if (proposal.action !== FixAction.ResendCorrected) return undefined

  const entry = Object.entries(proposal.params).find(
    ([key, value]) => IDENTITY_PARAMS.includes(key) && value !== undefined && !WHOLE_TOKEN.test(value),
  )

  return entry?.[0]
}
