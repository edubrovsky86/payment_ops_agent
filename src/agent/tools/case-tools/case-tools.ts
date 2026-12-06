import { createCompareNamesTool } from './compare-names-tool'
import { createValidateIbanTool } from './validate-iban-tool'
import { createCheckChainTxTool } from './check-chain-tx-tool'
import { createLookupAddressTool } from './lookup-address-tool'
import { createLookupPriorPaymentsTool } from './lookup-prior-payments-tool'
import { createGetPaymentEventsTool } from './get-payment-events-tool'

import type { AgentTool, CaseToolContext } from '../agent-tool'
import type { ChainReader } from '../chain-reader'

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
    createLookupAddressTool(context, chain),
    createLookupPriorPaymentsTool(context),
    createGetPaymentEventsTool(context),
  ]
}
