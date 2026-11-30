import { UnknownTokenError } from '../../pseudonym'
import type { TokenKind, TokenMap } from '../../pseudonym'
import type { EvidenceBundle } from '../../../contract/cases/evidenceBundle'

/**
 * The case a tool works on. Tools resolve the tokens the model sends against `tokens` and read the real bundle,
 * but build every result from `tokenized`, so a result never holds a real name or account.
 */
export interface CaseToolContext {
  readonly real: EvidenceBundle
  readonly tokenized: EvidenceBundle
  readonly tokens: TokenMap
}

/**
 * Resolves a token a tool accepts. A token of another kind is refused like an unknown one, so a tool can never be
 * used to measure a value it is not meant to look at (for example the length of a name).
 * @param context - the case whose tokens are resolved
 * @param token - what the model sent
 * @param kinds - the kinds the tool accepts
 * @returns the real value
 * @throws UnknownTokenError when the token is unknown or not of an accepted kind
 */
export function resolveToken(context: CaseToolContext, token: string, kinds: readonly TokenKind[]): string {
  if (!kinds.includes(context.tokens.kindOf(token))) throw new UnknownTokenError(token)
  return context.tokens.resolve(token)
}
