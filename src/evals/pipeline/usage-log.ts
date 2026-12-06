import { LlmCallOutcome } from '../../agent/llm/llm-call-log'
import { addCost, callCostMicroUsd } from '../../agent/llm/model-cost'
import type { AgentUsage } from './agent-provider'

import type { LlmCallEntry, LlmCallLog } from '../../agent/llm/llm-call-log'

/** Outcomes of a call that got a usable answer, or a reminder to give one. Every other outcome is a fallback to an escalation. */
const ANSWERED_OUTCOMES: readonly LlmCallOutcome[] = [
  LlmCallOutcome.ToolUse,
  LlmCallOutcome.Reminded,
  LlmCallOutcome.Proposal,
]

/** Call log that only adds up tokens, cost and latency: fixtures are not cases, so there is no `llm_calls` row to write. */
export class UsageLog implements LlmCallLog {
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
