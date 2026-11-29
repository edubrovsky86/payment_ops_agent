import { z } from 'zod'

import { paymentSchema } from '../../types'
import { defineTool } from './agentTool'
import type { AgentTool } from './agentTool'
import type { CaseToolContext } from './caseToolContext'

export const LOOKUP_PRIOR_PAYMENTS_TOOL = 'lookup_prior_payments'

const NOT_ALPHANUMERIC = /[^a-z0-9]/g

const inputSchema = z.strictObject({
  creditorAccount: z
    .string()
    .optional()
    .describe('Only payments to this account, given as a token such as [IBAN:message#1]. Omit for all prior payments'),
})

/**
 * Lists earlier payments of the same customer, to tell whether a beneficiary has been paid before.
 * @param context - the case whose prior payments the tool lists
 * @returns the tool
 */
export function createLookupPriorPaymentsTool(context: CaseToolContext): AgentTool {
  return defineTool({
    name: LOOKUP_PRIOR_PAYMENTS_TOOL,
    description:
      "Lists the customer's earlier payments with their status. Pass " +
      'creditorAccount (a token) to see only payments to that account: a settled one means the beneficiary has ' +
      'been paid before.',
    inputSchema,
    run: (input) => {
      const wanted =
        input.creditorAccount === undefined ? undefined : compact(context.tokens.resolve(input.creditorAccount))
      const payments = context.tokenized.priorPayments.filter(
        (_, i) => wanted === undefined || compact(context.real.priorPayments[i]?.creditor.account ?? '') === wanted,
      )
      return { payments: payments.map((payment) => z.encode(paymentSchema, payment)) }
    },
  })
}

function compact(account: string): string {
  return account.toLowerCase().replace(NOT_ALPHANUMERIC, '')
}
