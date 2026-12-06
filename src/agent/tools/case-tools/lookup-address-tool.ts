import { z } from 'zod'
import { TokenKind } from '../../../pseudonym'
import { defineTool, resolveToken } from '../agent-tool'

import type { AgentTool, CaseToolContext } from '../agent-tool'
import type { ChainReader } from '../chain-reader'

const LOOKUP_ADDRESS_TOOL = 'lookup_address'

const WALLET_KINDS = [TokenKind.Wallet]

const lookupAddressInput = z.strictObject({
  address: z.string().describe('A WALLET token from the evidence, for example [WALLET:creditor]'),
})

/**
 * Looks up on which networks a wallet address of the case exists. The model never sees the address: it sends a
 * token and gets network names.
 * @param context - the case whose tokens the tool resolves
 * @param chain - the chain read model
 * @returns the tool
 */
export function createLookupAddressTool(context: CaseToolContext, chain: ChainReader): AgentTool {
  return defineTool({
    name: LOOKUP_ADDRESS_TOOL,
    description:
      'Lists the networks a wallet address, given by token, exists on. Use it for SC_WRONG_NETWORK: an address ' +
      'that exists only on other networks than the one check_chain_tx reports is the evidence for a resend on ' +
      'one of them. An empty list means a fresh address, valid on every network: the chain gives no evidence, ' +
      "so rely on the customer's message.",
    inputSchema: lookupAddressInput,
    run: async (input) => ({ networks: await chain.networksOf(resolveToken(context, input.address, WALLET_KINDS)) }),
  })
}
