/** Longest reply the model may produce. A proposal or a tool call is a few hundred tokens. */
export const MAX_OUTPUT_TOKENS = 2_000

/** The client never retries on its own: the caller's deadline covers the whole call and a failure escalates. */
export const SDK_MAX_RETRIES = 0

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

/** Name of the error `AbortSignal.timeout` aborts with. */
export const TIMEOUT_ERROR_NAME = 'TimeoutError'
