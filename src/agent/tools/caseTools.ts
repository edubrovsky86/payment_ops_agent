import { z } from 'zod'

import { describeIban } from '../../pseudonym/ibanValidation'
import { TokenKind } from '../../pseudonym/tokenFormat'
import { nameSimilarity } from '../../screening/screenPayment'
import { paymentSchema } from '../../../contract/payments/payment'
import { STABLECOIN_CONFIRMATIONS } from '../../../contract/rails/railTypes'
import { defineTool, resolveToken, ToolInputError } from './agentTool'

import type { AgentTool, CaseToolContext } from './agentTool'
import type { ChainReader } from './chainReader'

const COMPARE_NAMES_TOOL = 'compare_names'

const SIMILARITY_DECIMALS = 3
const NAME_KINDS = [TokenKind.Name]

const compareNamesInput = z.strictObject({
  nameA: z.string().describe('A NAME token from the evidence, for example [NAME:creditor]'),
  nameB: z.string().describe('Another NAME token from the evidence, for example [NAME:holder]'),
})

const VALIDATE_IBAN_TOOL = 'validate_iban'

const IBAN_KINDS = [TokenKind.Iban, TokenKind.Account]

const validateIbanInput = z.strictObject({
  iban: z.string().describe('A token of an account or IBAN from the evidence, for example [IBAN:creditor]'),
})

const CHECK_CHAIN_TX_TOOL = 'check_chain_tx'

const checkChainTxInput = z.strictObject({
  paymentId: z.string().describe('The id of the case payment or of one of its prior payments, as in the evidence'),
})

const LOOKUP_ADDRESS_TOOL = 'lookup_address'

const WALLET_KINDS = [TokenKind.Wallet]

const lookupAddressInput = z.strictObject({
  address: z.string().describe('A WALLET token from the evidence, for example [WALLET:creditor]'),
})

const LOOKUP_PRIOR_PAYMENTS_TOOL = 'lookup_prior_payments'

const ACCOUNT_KINDS = [TokenKind.Iban, TokenKind.Wallet, TokenKind.Account]
const NOT_ALPHANUMERIC = /[^a-z0-9]/g

const lookupPriorPaymentsInput = z.strictObject({
  creditorAccount: z
    .string()
    .optional()
    .describe('Only payments to this account, given as a token such as [IBAN:message#1]. Omit for all prior payments'),
})

const GET_PAYMENT_EVENTS_TOOL = 'get_payment_events'

/**
 * Compares two names the case holds. The model never sees the names: it gets a similarity score.
 * @param context - the case whose tokens the tool resolves
 * @returns the tool
 */
function createCompareNamesTool(context: CaseToolContext): AgentTool {
  return defineTool({
    name: COMPARE_NAMES_TOOL,
    description:
      'Compares two names by token and returns their similarity from 0 (nothing in common) to 1 (identical), ' +
      'ignoring case, accents, punctuation, legal suffixes and word order. Use it for name mismatches (BE01).',
    inputSchema: compareNamesInput,
    run: (input) => {
      const score = nameSimilarity(
        resolveToken(context, input.nameA, NAME_KINDS),
        resolveToken(context, input.nameB, NAME_KINDS),
      )

      return { similarity: Number(score.toFixed(SIMILARITY_DECIMALS)) }
    },
  })
}

/**
 * Checks an IBAN the case holds: country, length for the country and the mod-97 check digits.
 * @param context - the case whose tokens the tool resolves
 * @returns the tool
 */
function createValidateIbanTool(context: CaseToolContext): AgentTool {
  return defineTool({
    name: VALIDATE_IBAN_TOOL,
    description:
      'Checks the structure of an IBAN given by token: country code, whether its length matches the country, and ' +
      'whether the check digits are valid. Use it to tell a mistyped IBAN from a valid one.',
    inputSchema: validateIbanInput,
    run: (input) => describeIban(resolveToken(context, input.iban, IBAN_KINDS)),
  })
}

/**
 * Reads the on-chain state of a stablecoin payment of the case.
 * @param context - the case whose payment ids the tool accepts
 * @param chain - the chain read model
 * @returns the tool
 */
function createCheckChainTxTool(context: CaseToolContext, chain: ChainReader): AgentTool {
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

/**
 * Looks up on which networks a wallet address of the case exists. The model never sees the address: it sends a
 * token and gets network names.
 * @param context - the case whose tokens the tool resolves
 * @param chain - the chain read model
 * @returns the tool
 */
function createLookupAddressTool(context: CaseToolContext, chain: ChainReader): AgentTool {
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

function compact(account: string): string {
  return account.toLowerCase().replace(NOT_ALPHANUMERIC, '')
}

/**
 * Lists earlier payments of the same customer, to tell whether a beneficiary has been paid before.
 * @param context - the case whose prior payments the tool lists
 * @returns the tool
 */
function createLookupPriorPaymentsTool(context: CaseToolContext): AgentTool {
  return defineTool({
    name: LOOKUP_PRIOR_PAYMENTS_TOOL,
    description:
      "Lists the customer's earlier payments with their status. Pass " +
      'creditorAccount (a token) to see only payments to that account: a settled one means the beneficiary has ' +
      'been paid before.',
    inputSchema: lookupPriorPaymentsInput,
    run: (input) => {
      const wanted =
        input.creditorAccount === undefined
          ? undefined
          : compact(resolveToken(context, input.creditorAccount, ACCOUNT_KINDS))

      const payments = context.tokenized.priorPayments.filter(
        (_, i) => wanted === undefined || compact(context.real.priorPayments[i]?.creditor.account ?? '') === wanted,
      )

      return { payments: payments.map((payment) => z.encode(paymentSchema, payment)) }
    },
  })
}

/**
 * Lists the rail events of the case payment.
 * @param context - the case whose events the tool lists
 * @returns the tool
 */
function createGetPaymentEventsTool(context: CaseToolContext): AgentTool {
  return defineTool({
    name: GET_PAYMENT_EVENTS_TOOL,
    description: 'Lists the rail events of the failed payment in order, each with its type and reason code.',
    inputSchema: z.strictObject({}),
    run: () => ({ events: context.tokenized.events }),
  })
}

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
