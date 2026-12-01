import { Confidence } from '../../../contract/gateway/confidence'
import { FixAction } from '../../../contract/cases/fixAction'
import { proposalSchema } from '../../../contract/gateway/proposal'
import { LlmStopReason, LlmContentBlockType } from '../llmClient'
import { FallbackCause } from './fallbackCause'

import type { Proposal } from '../../../contract/gateway/proposal'
import type { LlmClient, LlmRequest, LlmResponse, LlmUsage } from '../llmClient'

/** Name of the error `AbortSignal.timeout` aborts with. */
const TIMEOUT_ERROR_NAME = 'TimeoutError'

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
 * Calls the model with a deadline and turns its final answer into a proposal. Timeouts, provider errors, invalid
 * JSON and answers that fail the proposal schema all become an `escalate` proposal.
 * @param client - the model client
 * @param request - the call without its signal
 * @param timeoutMs - deadline for the whole call
 * @returns a parsed proposal or an escalate fallback
 */
export async function requestProposal(
  client: LlmClient,
  request: Omit<LlmRequest, 'signal'>,
  timeoutMs: number,
): Promise<ProposalResult> {
  const signal = AbortSignal.timeout(timeoutMs)

  try {
    const response = await client.complete({
      promptVersion: request.promptVersion,
      system: request.system,
      messages: request.messages,
      tools: request.tools,
      signal,
    })

    return parseProposal(response)
  } catch (cause) {
    const timedOut = signal.aborted && isTimeout(signal.reason)
    return fallback(timedOut ? FallbackCause.Timeout : FallbackCause.CallFailed, { cause })
  }
}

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

function isTimeout(reason: unknown): boolean {
  return reason instanceof Error && reason.name === TIMEOUT_ERROR_NAME
}
