import { readFileSync } from 'node:fs'
import path from 'node:path'

import { AgentLoop } from '../agent/agentLoop/agentLoop'
import { CaseAgent } from '../agent/caseAgent'
import { FailSafeLlmCallLog } from '../agent/llm/llmCallLog'
import { LlmCallRepository } from '../agent/llm/llmCall.repository'
import { createAnthropicLlmClient } from '../agent/anthropic/createAnthropicLlmClient'
import { ChainTransferRepository } from '../agent/tools/chainTransfer.repository'
import { CaseRepository } from '../cases/case.repository'
import { CaseRoutingService } from './caseRouting.service'
import { GatewayService } from '../gateway/proposals/gateway.service'
import { LedgerRepository } from '../ledger/ledgerRepository/ledger.repository'
import { ResendPaymentRepository } from '../payments/store/resendPayment.repository'
import { parseStablecoinScenario } from '../rails/stablecoinSim/stablecoinScenario'

import type { LlmClient } from '../agent/llm/llmClient.types'
import type { CaseRouter } from '../cases/caseRouter.types'
import type { Env } from '../config/env'
import type { Database } from '../db/database'
import type { Logger } from '../logger/logger'
import type { StablecoinScenario } from '../rails/stablecoinSim/stablecoinScenario'
import type { CaseQueue } from './caseProcessor'

/** What the case router is built from. */
export interface CaseRouterWiring {
  readonly db: Database
  readonly queue: CaseQueue
  readonly logger: Logger
  readonly llm: Pick<Env, 'ANTHROPIC_API_KEY' | 'LLM_AGENT_MODEL'>
  /** Replaces the Anthropic client, so a test can run the real wiring with a mock model. */
  readonly llmClient?: LlmClient
  /** Defaults to the demo scenario file. Tests pass the scenario their simulator runs. */
  readonly stablecoinScenario?: StablecoinScenario
}

/** The stablecoin scenario the web process's simulator runs: its address registry answers `lookup_address`. */
const STABLECOIN_SCENARIO_FILE = path.join(import.meta.dirname, '../../scenarios/stablecoin/default.json')

/**
 * Reads the scenario the web process's simulator runs. The case processor has no chain, so the address registry
 * comes from the same file. Read synchronously when the agent is built, so `createCaseRouter` stays synchronous.
 */
function readDemoStablecoinScenario(): StablecoinScenario {
  return parseStablecoinScenario(JSON.parse(readFileSync(STABLECOIN_SCENARIO_FILE, 'utf8')))
}

function createAgent(wiring: CaseRouterWiring): CaseAgent | undefined {
  const { ANTHROPIC_API_KEY: apiKey, LLM_AGENT_MODEL: model } = wiring.llm

  const client =
    wiring.llmClient ??
    (apiKey === undefined || apiKey === '' ? undefined : createAnthropicLlmClient({ apiKey, model }))

  if (client === undefined) return undefined

  const callLog = new FailSafeLlmCallLog(new LlmCallRepository(wiring.db), wiring.logger)
  const loop = new AgentLoop(client, callLog, model)

  const { networkAddresses } = wiring.stablecoinScenario ?? readDemoStablecoinScenario()

  return new CaseAgent(loop, new ChainTransferRepository(wiring.db, networkAddresses), wiring.logger)
}

/**
 * Builds the real router: the gateway over the ledger, rules first, and the agent for what the rules leave.
 * Without `ANTHROPIC_API_KEY` there is no agent: the rules still work and cases for the agent are escalated.
 * @param wiring - the database, the case queue, the logger and the model settings
 * @returns the router the case processor calls for each claimed case
 */
export function createCaseRouter(wiring: CaseRouterWiring): CaseRouter {
  const { db, logger } = wiring
  const ledger = new LedgerRepository(db)
  const gateway = new GatewayService({ db, ledger, accounts: ledger, resendPayments: new ResendPaymentRepository() })
  const agent = createAgent(wiring)
  if (agent === undefined) logger.warn('ANTHROPIC_API_KEY is not set: cases for the agent are escalated')

  return new CaseRoutingService({
    cases: new CaseRepository(db),
    gateway,
    queue: wiring.queue,
    logger,
    ...(agent === undefined ? {} : { agent }),
  })
}
