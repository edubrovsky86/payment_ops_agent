'use client'

import { useLoadDemoBatch } from '../useLoadDemoBatch'
import type { DemoBatchState } from '../demoBatchState'
import styles from './DemoBatchControl.module.css'

/** The "Load demo batch" button, its progress and the message of the open-case guard. */
export function DemoBatchControl() {
  const { state, load } = useLoadDemoBatch()
  return (
    <div className={styles.control}>
      <button type="button" className={styles.button} disabled={state.type === 'loading'} onClick={load}>
        {state.type === 'loading' ? 'Loading demo batch…' : 'Load demo batch'}
      </button>
      <p className={styles.environment}>Demo environment: rails and data are simulated.</p>
      <DemoBatchMessage state={state} />
    </div>
  )
}

function DemoBatchMessage({ state }: { state: DemoBatchState }) {
  switch (state.type) {
    case 'idle':
    case 'loading':
      return null
    case 'loaded':
      return (
        <p role="status">
          Created {state.result.paymentsCreated} payments. The simulated rails answer within seconds and the cases
          appear as they do.
        </p>
      )
    case 'refused':
      return (
        <p role="alert" className={styles.refused}>
          {state.message}
        </p>
      )
    case 'failed':
      return <p role="alert">{state.message}</p>
    default:
      return assertNever(state)
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled state: ${JSON.stringify(value)}`)
}
