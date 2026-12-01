import { assertNever } from '../../contract/errors/unreachableError'

import type { LoadDemoBatchResponse } from '../../contract/api'

/** Tags of `DemoBatchState`. */
export const DemoBatchStateType = {
  Idle: 'idle',
  Loading: 'loading',
  Loaded: 'loaded',
  Refused: 'refused',
  Failed: 'failed',
} as const

/** Where a click on "Load demo batch" stands. A refusal by the open-case guard is its own state. */
export type DemoBatchState =
  | { readonly type: typeof DemoBatchStateType.Idle }
  | { readonly type: typeof DemoBatchStateType.Loading }
  | { readonly type: typeof DemoBatchStateType.Loaded; readonly result: LoadDemoBatchResponse }
  | { readonly type: typeof DemoBatchStateType.Refused; readonly message: string }
  | { readonly type: typeof DemoBatchStateType.Failed; readonly message: string }

/** Tags of `DemoBatchEvent`. */
export const DemoBatchEventType = {
  Started: 'started',
  Succeeded: 'succeeded',
  Refused: 'refused',
  Failed: 'failed',
} as const

/** Events that move a `DemoBatchState`. */
export type DemoBatchEvent =
  | { readonly type: typeof DemoBatchEventType.Started }
  | { readonly type: typeof DemoBatchEventType.Succeeded; readonly result: LoadDemoBatchResponse }
  | { readonly type: typeof DemoBatchEventType.Refused; readonly message: string }
  | { readonly type: typeof DemoBatchEventType.Failed; readonly message: string }

export const IDLE_DEMO_BATCH: DemoBatchState = { type: DemoBatchStateType.Idle }

/**
 * Reducer of the demo batch control. Every event after the first replaces the state, so a new click can follow a
 * success, a refusal or a failure.
 * @param _state - current state, which no event depends on
 * @param event - what happened
 * @returns the next state
 */
export function demoBatchReducer(_state: DemoBatchState, event: DemoBatchEvent): DemoBatchState {
  switch (event.type) {
    case DemoBatchEventType.Started:
      return { type: DemoBatchStateType.Loading }
    case DemoBatchEventType.Succeeded:
      return { type: DemoBatchStateType.Loaded, result: event.result }
    case DemoBatchEventType.Refused:
      return { type: DemoBatchStateType.Refused, message: event.message }
    case DemoBatchEventType.Failed:
      return { type: DemoBatchStateType.Failed, message: event.message }
    default:
      return assertNever(event)
  }
}
