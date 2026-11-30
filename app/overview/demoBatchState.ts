import type { LoadDemoBatchResponse } from '../../src/api-contract'

/** Where a click on "Load demo batch" stands. A refusal by the open-case guard is its own state. */
export type DemoBatchState =
  | { readonly type: 'idle' }
  | { readonly type: 'loading' }
  | { readonly type: 'loaded'; readonly result: LoadDemoBatchResponse }
  | { readonly type: 'refused'; readonly message: string }
  | { readonly type: 'failed'; readonly message: string }

/** Events that move a `DemoBatchState`. */
export type DemoBatchEvent =
  | { readonly type: 'started' }
  | { readonly type: 'succeeded'; readonly result: LoadDemoBatchResponse }
  | { readonly type: 'refused'; readonly message: string }
  | { readonly type: 'failed'; readonly message: string }

export const IDLE_DEMO_BATCH: DemoBatchState = { type: 'idle' }

/**
 * Reducer of the demo batch control. Every event after the first replaces the state, so a new click can follow a
 * success, a refusal or a failure.
 * @param _state - current state, which no event depends on
 * @param event - what happened
 * @returns the next state
 */
export function demoBatchReducer(_state: DemoBatchState, event: DemoBatchEvent): DemoBatchState {
  switch (event.type) {
    case 'started':
      return { type: 'loading' }
    case 'succeeded':
      return { type: 'loaded', result: event.result }
    case 'refused':
      return { type: 'refused', message: event.message }
    case 'failed':
      return { type: 'failed', message: event.message }
    default:
      return assertNever(event)
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled event: ${JSON.stringify(value)}`)
}
