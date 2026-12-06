import { HttpStatus } from '../../../contract/api/http-status.consts'
import { describeError } from '../../api-client/failed-call'
import { ApiError } from '../../api-client/api.errors'

import type { LoadDemoBatchResponse } from '../../../contract/api/demo-api.types'

/** Tags of `DemoBatchOutcome`. */
export const DemoBatchOutcomeType = {
  Idle: 'idle',
  Loaded: 'loaded',
  Refused: 'refused',
  Failed: 'failed',
} as const

/**
 * How the last click on "Load demo batch" ended. A refusal by the open-case guard is its own outcome. While a request
 * runs, the transition's pending flag says so.
 */
export type DemoBatchOutcome =
  | { readonly type: typeof DemoBatchOutcomeType.Idle }
  | { readonly type: typeof DemoBatchOutcomeType.Loaded; readonly result: LoadDemoBatchResponse }
  | { readonly type: typeof DemoBatchOutcomeType.Refused; readonly message: string }
  | { readonly type: typeof DemoBatchOutcomeType.Failed; readonly message: string }

export const IDLE_DEMO_BATCH: DemoBatchOutcome = { type: DemoBatchOutcomeType.Idle }

/**
 * The outcome of a failed load. The guard answers 409 while too many cases are `new` or `processing`.
 * @param error - what the client threw
 * @returns a refusal for the guard's answer, a failure for anything else
 */
export function demoBatchFailure(error: unknown): DemoBatchOutcome {
  const message = describeError(error)

  return error instanceof ApiError && error.status === HttpStatus.Conflict
    ? { type: DemoBatchOutcomeType.Refused, message }
    : { type: DemoBatchOutcomeType.Failed, message }
}
