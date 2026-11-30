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
