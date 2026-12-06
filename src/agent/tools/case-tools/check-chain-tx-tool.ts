import { z } from 'zod'
import { STABLECOIN_CONFIRMATIONS } from '../../../../contract/rails/rail-types'
import { defineTool } from '../agent-tool'
import { ToolInputError } from '../tools.errors'

import type { AgentTool, CaseToolContext } from '../agent-tool'
import type { ChainReader } from '../chain-reader'

const CHECK_CHAIN_TX_TOOL = 'check_chain_tx'

const checkChainTxInput = z.strictObject({
  paymentId: z.string().describe('The id of the case payment or of one of its prior payments, as in the evidence'),
})

/**
 * Reads the on-chain state of a stablecoin payment of the case.
 * @param context - the case whose payment ids the tool accepts
 * @param chain - the chain read model
 * @returns the tool
 */
export function createCheckChainTxTool(context: CaseToolContext, chain: ChainReader): AgentTool {
  const knownIds = new Set<string>([
    context.real.payment.id,
    ...context.real.priorPayments.map((payment) => payment.id),
  ])

  return defineTool({
    name: CHECK_CHAIN_TX_TOOL,
    description:
      'Reads what the chain holds for a stablecoin payment: network, confirmations so far and whether the ' +
      'transfer is final. Use it for SC_WRONG_NETWORK to see which network the payment used.',
    inputSchema: checkChainTxInput,
    run: async (input) => {
      if (!knownIds.has(input.paymentId)) throw new ToolInputError('That payment id does not belong to this case')

      const transfer = await chain.readTransfer(input.paymentId)

      if (transfer === undefined) return { found: false }

      return {
        found: true,
        network: transfer.network,
        ...(transfer.confirmations === undefined ? {} : { confirmations: transfer.confirmations }),
        final: transfer.final,
        confirmationsRequired: STABLECOIN_CONFIRMATIONS,
      }
    },
  })
}
