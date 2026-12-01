'use client'

import { assertNever } from '../../../contract/errors/unreachableError'
import { useLoadDemoBatch } from '../useLoadDemoBatch'
import styles from './DemoBatchControl.module.css'
import { DemoBatchStateType } from '../demoBatchState'

import type { DemoBatchState } from '../demoBatchState'

/** The "Load demo batch" button, its progress and the message of the open-case guard. */
export function DemoBatchControl() {
  const { state, load, disabled } = useLoadDemoBatch()

  return (
    <div className={styles.control}>
      <button type="button" className={styles.button} disabled={disabled} onClick={load}>
        {state.type === DemoBatchStateType.Loading ? 'Loading demo batch…' : 'Load demo batch'}
      </button>
      <p className={styles.environment}>Demo environment: rails and data are simulated.</p>
      <DemoBatchMessage state={state} />
    </div>
  )
}

function DemoBatchMessage({ state }: { state: DemoBatchState }) {
  switch (state.type) {
    case DemoBatchStateType.Idle:
    case DemoBatchStateType.Loading:
      return null
    case DemoBatchStateType.Loaded:
      return (
        <p role="status">
          Created {state.result.paymentsCreated} payments. The simulated rails answer within seconds and the cases
          appear as they do.
        </p>
      )
    case DemoBatchStateType.Refused:
      return (
        <p role="alert" className={styles.refused}>
          {state.message}
        </p>
      )
    case DemoBatchStateType.Failed:
      return <p role="alert">{state.message}</p>
    default:
      return assertNever(state)
  }
}
