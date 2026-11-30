import { z } from 'zod'

import { evidenceBundleSchema } from '../../../contract/cases/evidenceBundle'
import type { EvidenceBundle } from '../../../contract/cases/evidenceBundle'
import { LlmRole } from '../llmClient'
import type { LlmMessage } from '../llmClient'

const LESS_THAN = /</g

/**
 * Builds the first message of a run: the tokenized evidence as JSON between `<evidence>` tags. The JSON keeps
 * customer text inside quoted strings, and `<` is escaped so the text cannot close the tag.
 * @param evidence - the evidence bundle after `tokenizeEvidence`
 * @returns the user message
 */
export function buildEvidenceMessage(evidence: EvidenceBundle): LlmMessage {
  const json = JSON.stringify(z.encode(evidenceBundleSchema, evidence), null, 2).replace(LESS_THAN, '\\u003c')
  const text = `Investigate this failed payment and propose a fix.\n<evidence>\n${json}\n</evidence>`

  return { role: LlmRole.User, content: [{ type: 'llmText', text }] }
}
