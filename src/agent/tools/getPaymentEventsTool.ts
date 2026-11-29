import { z } from 'zod'

import { defineTool } from './agentTool'
import type { AgentTool } from './agentTool'
import type { CaseToolContext } from './caseToolContext'

export const GET_PAYMENT_EVENTS_TOOL = 'get_payment_events'

/**
 * Lists the rail events of the case payment.
 * @param context - the case whose events the tool lists
 * @returns the tool
 */
export function createGetPaymentEventsTool(context: CaseToolContext): AgentTool {
  return defineTool({
    name: GET_PAYMENT_EVENTS_TOOL,
    description: 'Lists the rail events of the failed payment in order, each with its type and reason code.',
    inputSchema: z.strictObject({}),
    run: () => ({ events: context.tokenized.events }),
  })
}
