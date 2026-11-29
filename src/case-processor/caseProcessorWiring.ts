import { AgentLoop, CaseAgent, FailSafeLlmCallLog, LlmCallRepository } from '../agent'
import { createAnthropicLlmClient } from '../agent/llm'
import { CaseRepository } from '../cases/caseRepository'
import { CaseRoutingService } from '../cases/caseRoutingService'
import { GatewayService } from '../gateway'
import { LedgerRepository } from '../ledger/ledgerRepository'
import { ResendPaymentRepository } from '../payments'

import type { ChainReader } from '../agent/tools/chainReader'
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
}

/**
 * The simulated chain lives in the web process, so a case processor cannot read it: every transfer is
 * reported as not broadcast and the agent decides from the rest of the evidence.
 */
const NO_CHAIN_ACCESS: ChainReader = { readTransfer: () => Promise.resolve(undefined) }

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
  if (apiKey === undefined || apiKey === '') return undefined
  const callLog = new FailSafeLlmCallLog(new LlmCallRepository(wiring.db), wiring.logger)
  const loop = new AgentLoop(createAnthropicLlmClient({ apiKey, model }), callLog, model)
  return new CaseAgent(loop, NO_CHAIN_ACCESS, wiring.logger)
}
