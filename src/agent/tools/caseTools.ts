import { createCheckChainTxTool } from './checkChainTxTool'
import { createCompareNamesTool } from './compareNamesTool'
import { createGetPaymentEventsTool } from './getPaymentEventsTool'
import { createLookupPriorPaymentsTool } from './lookupPriorPaymentsTool'
import { createValidateIbanTool } from './validateIbanTool'
import type { AgentTool } from './agentTool'
import type { CaseToolContext } from './caseToolContext'
import type { ChainReader } from './chainReader'

/**
 * Creates the tools of one case. All are read-only: none writes to the ledger, the case or the audit log.
 * @param context - the case the tools work on
 * @param chain - the chain read model
 * @returns the tools the model may call
 */
export function createCaseTools(context: CaseToolContext, chain: ChainReader): readonly AgentTool[] {
  return [
    createCompareNamesTool(context),
    createValidateIbanTool(context),
    createCheckChainTxTool(context, chain),
    createLookupPriorPaymentsTool(context),
    createGetPaymentEventsTool(context),
  ]
}
