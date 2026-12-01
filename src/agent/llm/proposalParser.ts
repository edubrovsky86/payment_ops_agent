import { Confidence, proposalSchema } from '../../../contract/gateway/proposal'
import { FixAction } from '../../../contract/cases/caseEnums'
import { LlmStopReason, LlmContentBlockType } from '../llmClient'

import type { Proposal } from '../../../contract/gateway/proposal'
import type { LlmResponse, LlmUsage } from '../llmClient'

/** Why a model call did not produce a usable proposal. */
export const FallbackCause = {
  Timeout: 'timeout',
  CallFailed: 'call_failed',
  NoText: 'no_text',
  InvalidJson: 'invalid_json',
  InvalidProposal: 'invalid_proposal',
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

/**
 * Validates the text of a model response as a `Proposal`. The text must be exactly the JSON object, with no
 * wrapper text.
 * @param response - the model's final response
 * @returns the proposal, or an `escalate` fallback naming the cause
 */
export function parseProposal(response: LlmResponse): ProposalResult {
  if (response.stopReason !== LlmStopReason.EndTurn) return fallback(FallbackCause.NotFinished, { response })

  const text = response.content
    .flatMap((block) => (block.type === LlmContentBlockType.LlmText ? [block.text] : []))
    .join('')
    .trim()

  if (text === '') return fallback(FallbackCause.NoText, { response })

  const json = parseJson(text)

  if (!json.ok) return fallback(FallbackCause.InvalidJson, { response, cause: json.error })

  const parsed = proposalSchema.safeParse(json.value)

  if (!parsed.success) return fallback(FallbackCause.InvalidProposal, { response, cause: parsed.error })

  return { type: ProposalResultType.ProposalParsed, proposal: parsed.data, response }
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

type JsonResult = { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: unknown }

function parseJson(text: string): JsonResult {
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch (error) {
    return { ok: false, error }
  }
}

interface FallbackDetails {
  readonly cause?: unknown
  readonly response?: LlmResponse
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
