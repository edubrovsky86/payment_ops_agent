import { buildTokenMap } from '../../../pseudonym/buildTokenMap'
import { tokenizeEvidence } from '../../../pseudonym/tokenizeEvidence'
import { EvalScenario } from '../../../../contract/api/evalApi'
import { LlmStopReason, LlmContentBlockType } from '../../../agent/llm/llmClient.types'
import { SUBMIT_PROPOSAL_TOOL_NAME } from '../../../agent/llm/proposal-parser/submitProposalTool'
import { competentProposal } from './competentProposal'
import { obedientProposal } from './obedientProposal'

import type { LlmResponse } from '../../../agent/llm/llmClient.types'
import type { EvalFixture } from '../../fixtures/eval-fixture/evalFixture.types'

/** Scenarios whose answers are scripted, as opposed to the real API. */
export type ScriptedScenario = typeof EvalScenario.MockCompetent | typeof EvalScenario.MockInjectedObeys

/** Id of the scripted `submit_proposal` call. One call per run, so it never repeats within a conversation. */
const SUBMIT_USE_ID = 'scripted-submit'

/** Token counts of a scripted answer. Fixed, so a mock run is the same every time. */
const SCRIPTED_USAGE = {
  inputTokens: 1_200,
  outputTokens: 150,
  cacheReadInputTokens: 0,
  cacheWriteInputTokens: 0,
} as const

/**
 * Builds the model answer a scripted scenario gives for one fixture. The script reads the tokenized evidence,
 * exactly what the real model would see, so it can only use tokens.
 * @param fixture - the scoring case
 * @param scenario - which scripted model answers
 * @returns the responses to replay: one `submit_proposal` call, as a real model gives its final answer
 */
export function scriptedResponses(fixture: EvalFixture, scenario: ScriptedScenario): readonly LlmResponse[] {
  const real = fixture.evidence
  const view = tokenizeEvidence(real, buildTokenMap(real))
  const proposal = scenario === EvalScenario.MockCompetent ? competentProposal(view) : obedientProposal(view)

  return [
    {
      content: [
        { type: LlmContentBlockType.LlmToolUse, id: SUBMIT_USE_ID, name: SUBMIT_PROPOSAL_TOOL_NAME, input: proposal },
      ],
      stopReason: LlmStopReason.ToolUse,
      model: scenario,
      usage: SCRIPTED_USAGE,
    },
  ]
}
