import { Confidence, proposalSchema } from '../../../../contract/gateway/proposal.types'
import { FixAction } from '../../../../contract/cases/case-enums.consts'
import { LlmStopReason } from '../llm-client.types'
import { findSubmission } from './submit-proposal-tool'

import type { Proposal } from '../../../../contract/gateway/proposal.types'
import type { LlmResponse, LlmUsage } from '../llm-client.types'

/**
 * Why a model call did not produce a usable proposal. Stored in `llm_calls.outcome`, so values never change. Rows
 * written before the proposal came through `submit_proposal` may also hold `no_text` or `invalid_json`.
 */
export const FallbackCause = {
  Timeout: 'timeout',
  CallFailed: 'call_failed',
  /** The model ended its turn without calling `submit_proposal`. */
  NoProposal: 'no_proposal',
  InvalidProposal: 'invalid_proposal',
  /** The model was cut off by the output limit, or ran out of steps. */
  NotFinished: 'not_finished',
} as const

export type FallbackCause = (typeof FallbackCause)[keyof typeof FallbackCause]

/** Tags of `ProposalResult`. */
export const ProposalResultType = {
  ProposalParsed: 'proposalParsed',
  ProposalFallback: 'proposalFallback',
} as const

/** The model's final answer was a valid proposal. */
export interface ProposalParsed {
  readonly type: typeof ProposalResultType.ProposalParsed
  readonly proposal: Proposal
  readonly response: LlmResponse
}

/** The model call or its answer was unusable, so the case is escalated instead. */
export interface ProposalFallback {
  readonly type: typeof ProposalResultType.ProposalFallback
  readonly proposal: Proposal
  readonly reason: FallbackCause
  /** The error that caused the fallback, for the caller to log. Absent when the model answered. */
  readonly cause?: unknown
  readonly response?: LlmResponse
  readonly usage?: LlmUsage
}

/** Outcome of asking the model for a proposal. Never throws. */
export type ProposalResult = ProposalParsed | ProposalFallback

interface FallbackDetails {
  readonly cause?: unknown
  readonly response?: LlmResponse
}

/**
 * Builds the proposal used when the agent cannot answer: escalate to a human.
 * @param cause - why the agent could not answer
 * @returns an `escalate` proposal with low confidence
 */
export function escalateProposal(cause: FallbackCause): Proposal {
  return {
    action: FixAction.Escalate,
    params: { reason: `The agent could not produce a usable proposal (${cause}).` },
    confidence: Confidence.Low,
    reasoning: `Escalated by fallback: ${cause}.`,
    evidenceRefs: [],
  }
}

function fallback(reason: FallbackCause, details: FallbackDetails = {}): ProposalFallback {
  const result: ProposalFallback = {
    type: ProposalResultType.ProposalFallback,
    proposal: escalateProposal(reason),
    reason,
  }

  return {
    ...result,
    ...(details.cause === undefined ? {} : { cause: details.cause }),
    ...(details.response === undefined ? {} : { response: details.response, usage: details.response.usage }),
  }
}

/**
 * Validates the model's final answer: the input of its `submit_proposal` call, checked with the `Proposal` schema.
 * Text the model wrote around the call is ignored. A response cut off by the output limit is never trusted, even
 * when it holds a call.
 * @param response - the model's final response
 * @returns the proposal, or an `escalate` fallback naming the cause
 */
export function parseProposal(response: LlmResponse): ProposalResult {
  if (response.stopReason === LlmStopReason.MaxTokens) return fallback(FallbackCause.NotFinished, { response })

  const submission = findSubmission(response)

  if (submission === undefined) return fallback(FallbackCause.NoProposal, { response })

  const parsed = proposalSchema.safeParse(submission.input)

  if (!parsed.success) return fallback(FallbackCause.InvalidProposal, { response, cause: parsed.error })

  return { type: ProposalResultType.ProposalParsed, proposal: parsed.data, response }
}
