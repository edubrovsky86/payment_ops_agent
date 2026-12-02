import { AgentLoop } from '../../agent/agentLoop'
import { CaseAgent } from '../../agent/caseAgent'
import { LlmCallOutcome } from '../../agent/llm/llmCallLog'
import { addCost, callCostMicroUsd } from '../../agent/llm/modelCost'
import { MockChainReader } from '../../testing/mocks/mockChainReader'
import { MockLlmClient } from '../../testing/mocks/mockLlmClient'
import { scriptedResponses } from './scriptedModel'

import type { LlmCallEntry, LlmCallLog } from '../../agent/llm/llmCallLog'
import type { LlmClient } from '../../agent/llm/llmClient'
import type { Logger } from '../../logger/logger'
import type { AddressRegistry } from '../../../contract/rails/railTypes'
import type { EvalFixture } from '../fixtures/evalFixture'
import type { ScriptedScenario } from './scriptedModel'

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

/** Outcomes of a call that got a usable answer, or a reminder to give one. Every other outcome is a fallback to an escalation. */
const ANSWERED_OUTCOMES: readonly LlmCallOutcome[] = [
  LlmCallOutcome.ToolUse,
  LlmCallOutcome.Reminded,
  LlmCallOutcome.Proposal,
]

/** Call log that only adds up tokens, cost and latency: fixtures are not cases, so there is no `llm_calls` row to write. */
class UsageLog implements LlmCallLog {
  public record(entry: LlmCallEntry): Promise<void> {
    this._usage = {
      inputTokens: this._usage.inputTokens + entry.inputTokens,
      outputTokens: this._usage.outputTokens + entry.outputTokens,
      cacheReadInputTokens: this._usage.cacheReadInputTokens + entry.cacheReadInputTokens,
      cacheWriteInputTokens: this._usage.cacheWriteInputTokens + entry.cacheWriteInputTokens,
      costMicroUsd: addCost(this._usage.costMicroUsd, callCostMicroUsd(entry.model, entry)),
      latencyMs: this._usage.latencyMs + entry.latencyMs,
      fellBack: this._usage.fellBack || !ANSWERED_OUTCOMES.includes(entry.outcome),
    }

    return Promise.resolve()
  }

  public total(): AgentUsage {
    return this._usage
  }

  private _usage: AgentUsage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadInputTokens: 0,
    cacheWriteInputTokens: 0,
    costMicroUsd: 0n,
    latencyMs: 0,
    fellBack: false,
  }
}

function buildSession(client: LlmClient, model: string, environment: AgentEnvironment): AgentSession {
  const log = new UsageLog()
  const loop = new AgentLoop(client, log, model)
  const chain = new MockChainReader({}, environment.addresses)

  return { proposer: new CaseAgent(loop, chain, environment.logger), usage: () => log.total() }
}

/**
 * Provider whose model is scripted from each fixture (`scriptedModel.ts`).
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
