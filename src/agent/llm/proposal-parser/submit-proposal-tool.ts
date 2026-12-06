import { z } from 'zod'
import { Confidence } from '../../../../contract/gateway/proposal.types'
import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { LlmContentBlockType } from '../llm-client.types'

import type { LlmContentBlock, LlmResponse, LlmToolDefinition, LlmToolUse } from '../llm-client.types'

/** Name of the tool the model calls to give its final answer. */
export const SUBMIT_PROPOSAL_TOOL_NAME = 'submit_proposal'

/**
 * Input of `submit_proposal`, in the subset strict tools accept: every object closed, no length bounds. It is looser
 * than `proposalSchema`: it does not tie `params` to `action` and leaves the limits out, so the provider guarantees
 * the shape and `proposalSchema` decides validity.
 */
const submitProposalInputSchema = z.strictObject({
  action: z.enum(FixAction),
  params: z
    .union([
      z.strictObject({}).describe(`${FixAction.ReturnToSender}: no parameters.`),
      z
        .strictObject({
          creditorName: z.string().optional(),
          creditorAccount: z.string().optional(),
          network: z.string().optional(),
        })
        .describe(`${FixAction.ResendCorrected}: at least one corrected detail, as tokens (network as plain text).`),
      z
        .strictObject({ message: z.string() })
        .describe(`${FixAction.RequestInfo}: the message to the customer, plain text without tokens.`),
      z
        .strictObject({ reason: z.string() })
        .describe(`${FixAction.Escalate}: why a human must decide, plain text without tokens.`),
    ])
    .describe('The parameters of the chosen action, as the system prompt describes them.'),
  confidence: z.enum(Confidence),
  reasoning: z.string().describe('A short explanation.'),
  evidenceRefs: z.array(z.string()).describe('The parts of the evidence and the tools the reasoning rests on.'),
})

/**
 * The tool the model calls once, with its final proposal. It runs nothing: the loop ends on it. It is strict, so
 * the provider guarantees the input's shape; `parseProposal` still validates it with the `Proposal` schema.
 */
export const SUBMIT_PROPOSAL_TOOL: LlmToolDefinition = {
  name: SUBMIT_PROPOSAL_TOOL_NAME,
  description:
    'Submit your final proposal for this case. Call it exactly once, when you are done investigating. ' +
    'It ends the investigation.',
  inputSchema: z.toJSONSchema(submitProposalInputSchema),
  strict: true,
}

function isSubmission(block: LlmContentBlock): block is LlmToolUse {
  return block.type === LlmContentBlockType.LlmToolUse && block.name === SUBMIT_PROPOSAL_TOOL_NAME
}

/**
 * Finds the `submit_proposal` call in a response, if the model made one.
 * @param response - a model response
 * @returns the first `submit_proposal` call, or `undefined`
 */
export function findSubmission(response: LlmResponse): LlmToolUse | undefined {
  return response.content.find(isSubmission)
}
