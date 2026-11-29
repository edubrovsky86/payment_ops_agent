import type { TokenMap } from '../../pseudonym'
import type { EvidenceBundle } from '../../types'

/**
 * The case a tool works on. Tools resolve the tokens the model sends against `tokens` and read the real bundle,
 * but build every result from `tokenized`, so a result never holds a real name or account.
 */
export interface CaseToolContext {
  readonly real: EvidenceBundle
  readonly tokenized: EvidenceBundle
  readonly tokens: TokenMap
}
