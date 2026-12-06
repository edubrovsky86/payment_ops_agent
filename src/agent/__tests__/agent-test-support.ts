import { loadEvalFixtures } from '../../evals/fixtures/load-eval-fixtures'
import { LlmContentBlockType, LlmStopReason } from '../llm/llm-client.types'
import { SUBMIT_PROPOSAL_TOOL_NAME } from '../llm/proposal-parser/submit-proposal-tool'
import { buildTokenMap } from '../../pseudonym/build-token-map'
import { tokenizeEvidence } from '../../pseudonym/tokenize-evidence'
import { createLogger } from '../../logger/logger'
import { MockChainReader } from '../../testing/mocks/mock-chain-reader'
import { MockLlmCallLog } from '../../testing/mocks/mock-llm-call-log'
import { MockLlmClient } from '../../testing/mocks/mock-llm-client'
import { AgentLoop } from '../agent-loop/agent-loop'
import { CaseAgent } from '../case-agent'
import { buildEvidenceMessage, PROMPT_VERSION, SYSTEM_PROMPT } from '../agent-prompts'
import { AgentToolbox } from '../tools/agent-toolbox'
import { createCaseTools } from '../tools/case-tools/case-tools'
import type { Logger } from '../../logger/logger'
import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'
import type { AgentRun } from '../agent-loop/agent-loop'
import type { LlmContentBlock, LlmResponse } from '../llm/llm-client.types'
import type { ChainReader } from '../tools/chain-reader'

export const TEST_MODEL = 'mock-model'

/** Everything a test needs to run the agent against a scripted model. */
export interface AgentHarness {
  readonly agent: CaseAgent
  readonly loop: AgentLoop
  readonly client: MockLlmClient
  readonly log: MockLlmCallLog
  readonly chain: MockChainReader
}

/** A silent logger for tests. */
export const SILENT_LOGGER: Logger = createLogger('silent')

/** The evidence of the eval fixture whose id starts with `prefix`, such as `m01`. */
export function fixtureEvidence(prefix: string): EvidenceBundle {
  const fixture = loadEvalFixtures().find((candidate) => candidate.id.startsWith(`${prefix}-`))

  if (!fixture) throw new Error(`No fixture ${prefix}`)

  return fixture.evidence
}

/** A model reply that calls one tool. */
export function toolUseResponse(name: string, input: unknown, id = `use-${name}`): LlmResponse {
  return {
    content: [{ type: 'llmToolUse', id, name, input }],
    stopReason: LlmStopReason.ToolUse,
    model: TEST_MODEL,
    usage: { inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 900, cacheWriteInputTokens: 60 },
  }
}

/** A final model reply: the blocks given first (text, thinking), then a `submit_proposal` call holding the proposal. */
export function proposalResponse(proposal: unknown, before: readonly LlmContentBlock[] = []): LlmResponse {
  return {
    content: [
      ...before,
      { type: LlmContentBlockType.LlmToolUse, id: 'use-submit', name: SUBMIT_PROPOSAL_TOOL_NAME, input: proposal },
    ],
    stopReason: LlmStopReason.ToolUse,
    model: TEST_MODEL,
    usage: { inputTokens: 100, outputTokens: 20, cacheReadInputTokens: 900, cacheWriteInputTokens: 60 },
  }
}

/** Builds a `CaseAgent` over a scripted model, a mock call log and a mock chain reader. */
export function buildHarness(responses: readonly LlmResponse[], chain = new MockChainReader()): AgentHarness {
  const client = new MockLlmClient(responses)
  const log = new MockLlmCallLog()
  const loop = new AgentLoop(client, log, TEST_MODEL)

  return { agent: new CaseAgent(loop, chain, SILENT_LOGGER), loop, client, log, chain }
}

/** An agent run for the evidence, for tests that drive the loop directly. */
export function buildRun(evidence: EvidenceBundle, chain: ChainReader = new MockChainReader()): AgentRun {
  const tokens = buildTokenMap(evidence)
  const tokenized = tokenizeEvidence(evidence, tokens)

  return {
    caseId: evidence.caseId,
    promptVersion: PROMPT_VERSION,
    system: SYSTEM_PROMPT,
    firstMessage: buildEvidenceMessage(tokenized),
    toolbox: new AgentToolbox(createCaseTools({ real: evidence, tokenized, tokens }, chain)),
  }
}
