import { AgentLoop, CaseAgent, FailSafeLlmCallLog, LlmCallRepository } from '../agent'
import { createAnthropicLlmClient } from '../agent/llm'
import { ChainTransferRepository } from '../agent/tools/chainTransferRepository'
import { DbChainReader } from '../agent/tools/dbChainReader'
import { CaseRepository } from '../cases/caseRepository'
import { CaseRoutingService } from '../cases/caseRoutingService'
import { GatewayService } from '../gateway'
import { LedgerRepository } from '../ledger/ledgerRepository'
import { ResendPaymentRepository } from '../payments'

import type { LlmClient } from '../agent/llmClient'
import type { CaseProposer } from '../cases/caseRoutingService'
import type { CaseRouter } from '../cases/caseRouter'
import type { Env } from '../config/env'
import type { Database } from '../db'
import type { Logger } from '../logger'
import type { CaseEscalator } from './caseQueue'

/** What the case router is built from. */
export interface CaseRouterWiring {
  readonly db: Database
  readonly escalator: CaseEscalator
  readonly logger: Logger
  readonly llm: Pick<Env, 'ANTHROPIC_API_KEY' | 'LLM_AGENT_MODEL'>
  /** Replaces the Anthropic client, so a test can run the real wiring with a mock model. */
  readonly llmClient?: LlmClient
}

/**
 * Builds the real router: the gateway over the ledger, rules first, and the agent for what the rules leave.
 * Without `ANTHROPIC_API_KEY` there is no agent: the rules still work and cases for the agent are escalated.
 * @param wiring - the database, the escalation port, the logger and the model settings
 * @returns the router the case processor calls for each claimed case
 */
export function createCaseRouter(wiring: CaseRouterWiring): CaseRouter {
  const { db, logger } = wiring
  const ledger = new LedgerRepository(db)
  const gateway = new GatewayService({ db, ledger, accounts: ledger, resendPayments: new ResendPaymentRepository() })
  const proposer = createProposer(wiring)
  if (proposer === undefined) logger.warn('ANTHROPIC_API_KEY is not set: cases for the agent are escalated')

  return new CaseRoutingService({
    cases: new CaseRepository(db),
    submitter: gateway,
    escalation: wiring.escalator,
    logger,
    ...(proposer === undefined ? {} : { proposer }),
  })
}

function createProposer(wiring: CaseRouterWiring): CaseProposer | undefined {
  const { ANTHROPIC_API_KEY: apiKey, LLM_AGENT_MODEL: model } = wiring.llm

  const client =
    wiring.llmClient ??
    (apiKey === undefined || apiKey === '' ? undefined : createAnthropicLlmClient({ apiKey, model }))

  if (client === undefined) return undefined

  const callLog = new FailSafeLlmCallLog(new LlmCallRepository(wiring.db), wiring.logger)
  const loop = new AgentLoop(client, callLog, model)

  return new CaseAgent(loop, new DbChainReader(new ChainTransferRepository(wiring.db)), wiring.logger)
}
