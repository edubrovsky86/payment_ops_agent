import { AgentLoop } from '../../agent/agent-loop/agent-loop'
import { CaseAgent } from '../../agent/case-agent'
import { MockChainReader } from '../../testing/mocks/mock-chain-reader'
import { MockLlmClient } from '../../testing/mocks/mock-llm-client'
import { scriptedResponses } from './scripted-model/scripted-model'
import { UsageLog } from './usage-log'

import type { LlmClient } from '../../agent/llm/llm-client.types'
import type { Logger } from '../../logger/logger'
import type { AddressRegistry } from '../../../contract/rails/rail-types'
import type { EvalFixture } from '../fixtures/eval-fixture/eval-fixture.types'
import type { ScriptedScenario } from './scripted-model/scripted-model'

/** What the model calls for one fixture cost. */
export interface AgentUsage {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadInputTokens: number
  readonly cacheWriteInputTokens: number
  /** In millionths of a US dollar. Undefined when a call's model has no known price. */
  readonly costMicroUsd: bigint | undefined
  readonly latencyMs: number
  /** A call got no usable answer (timeout, provider error, invalid output) and the case was escalated. */
  readonly fellBack: boolean
}

/** The agent for one fixture, and a way to read what its calls cost once it is done. */
export interface AgentSession {
  /** Evidence in, a tokenized proposal out. It never throws. */
  readonly proposer: CaseAgent
  usage(): AgentUsage
}

/** Where the agent's answers come from. A session is built per fixture so usage is counted per fixture. */
export interface AgentProvider {
  /** The model that answers: a script name for the mock, the API model name otherwise. */
  readonly model: string
  session(fixture: EvalFixture): AgentSession
}

/** What every agent session of a run shares. */
export interface AgentEnvironment {
  /** Receives the agent's warnings. */
  readonly logger: Logger
  /**
   * The address registry `lookup_address` answers from: the stablecoin scenario's `networkAddresses`, the same
   * registry the case processor reads. The chain has no transfers, so `check_chain_tx` finds nothing.
   */
  readonly addresses: AddressRegistry
}

function buildSession(client: LlmClient, model: string, environment: AgentEnvironment): AgentSession {
  const log = new UsageLog()
  const loop = new AgentLoop(client, log, model)
  const chain = new MockChainReader({}, environment.addresses)

  return { proposer: new CaseAgent(loop, chain, environment.logger), usage: () => log.total() }
}

/**
 * Provider whose model is scripted from each fixture (`scripted-model.ts`).
 * @param scenario - which scripted model answers
 * @param environment - the logger and the address registry
 * @returns the provider
 */
export function createScriptedAgentProvider(scenario: ScriptedScenario, environment: AgentEnvironment): AgentProvider {
  return {
    model: scenario,
    session: (fixture) => buildSession(new MockLlmClient(scriptedResponses(fixture, scenario)), scenario, environment),
  }
}

/**
 * Provider that sends every fixture to one real client. Only the eval CLI builds it, and only on request.
 * @param client - the real model client
 * @param model - the model name, as logged and stored
 * @param environment - the logger and the address registry
 * @returns the provider
 */
export function createClientAgentProvider(
  client: LlmClient,
  model: string,
  environment: AgentEnvironment,
): AgentProvider {
  return { model, session: () => buildSession(client, model, environment) }
}
