import { AgentLoop, CaseAgent, LlmCallOutcome } from '../../agent'
import { MockChainReader } from '../../testing/mocks/mockChainReader'
import { MockLlmClient } from '../../testing/mocks/mockLlmClient'
import { scriptedResponses } from './scriptedModel'

import type { LlmCallEntry, LlmCallLog } from '../../agent'
import type { LlmClient } from '../../agent/llmClient'
import type { Logger } from '../../logger'
import type { EvidenceBundle } from '../../../contract/cases/evidenceBundle'
import type { SubmitProposalRequest } from '../../gateway/proposalSubmitter'
import type { EvalFixture } from '../fixtures'
import type { ScriptedScenario } from './scriptedModel'

/** The agent as the pipeline uses it: evidence in, a tokenized proposal out. It never throws. */
export interface EvalProposer {
  propose(evidence: EvidenceBundle): Promise<SubmitProposalRequest>
}

/** What the model calls for one fixture cost. */
export interface AgentUsage {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly latencyMs: number
  /** A call got no usable answer (timeout, provider error, invalid output) and the case was escalated. */
  readonly fellBack: boolean
}

/** The agent for one fixture, and a way to read what its calls cost once it is done. */
export interface AgentSession {
  readonly proposer: EvalProposer
  usage(): AgentUsage
}

/** Where the agent's answers come from. A session is built per fixture so usage is counted per fixture. */
export interface AgentProvider {
  /** The model that answers: a script name for the mock, the API model name otherwise. */
  readonly model: string
  session(fixture: EvalFixture): AgentSession
}

/**
 * Provider whose model is scripted from each fixture (`scriptedModel.ts`).
 * @param scenario - which scripted model answers
 * @param logger - receives the agent's warnings
 * @returns the provider
 */
export function createScriptedAgentProvider(scenario: ScriptedScenario, logger: Logger): AgentProvider {
  return {
    model: scenario,
    session: (fixture) => buildSession(new MockLlmClient(scriptedResponses(fixture, scenario)), scenario, logger),
  }
}

/**
 * Provider that sends every fixture to one real client. Only the eval CLI builds it, and only on request.
 * @param client - the real model client
 * @param model - the model name, as logged and stored
 * @param logger - receives the agent's warnings
 * @returns the provider
 */
export function createClientAgentProvider(client: LlmClient, model: string, logger: Logger): AgentProvider {
  return { model, session: () => buildSession(client, model, logger) }
}

function buildSession(client: LlmClient, model: string, logger: Logger): AgentSession {
  const log = new UsageLog()
  const loop = new AgentLoop(client, log, model)

  return { proposer: new CaseAgent(loop, new MockChainReader(), logger), usage: () => log.total() }
}

/** Outcomes of a call that got a usable answer. Every other outcome is a fallback to an escalation. */
const ANSWERED_OUTCOMES: readonly LlmCallOutcome[] = [LlmCallOutcome.ToolUse, LlmCallOutcome.Proposal]

/** Call log that only adds up tokens and latency: fixtures are not cases, so there is no `llm_calls` row to write. */
class UsageLog implements LlmCallLog {
  public record(entry: LlmCallEntry): Promise<void> {
    this._usage = {
      inputTokens: this._usage.inputTokens + entry.inputTokens,
      outputTokens: this._usage.outputTokens + entry.outputTokens,
      latencyMs: this._usage.latencyMs + entry.latencyMs,
      fellBack: this._usage.fellBack || !ANSWERED_OUTCOMES.includes(entry.outcome),
    }

    return Promise.resolve()
  }

  public total(): AgentUsage {
    return this._usage
  }

  private _usage: AgentUsage = { inputTokens: 0, outputTokens: 0, latencyMs: 0, fellBack: false }
}
