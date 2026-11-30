'use client'

import { ErrorState } from '../../components/ErrorState'
import { useRunMockEvals } from './useRunMockEvals'
import styles from './RunMockEvalsButton.module.css'

/** Runs the scripted evals again. The real model is never started from the page. */
export function RunMockEvalsButton() {
  const { running, error, run } = useRunMockEvals()

  return (
    <div className={styles.wrapper}>
      <button type="button" className={styles.button} onClick={run} disabled={running}>
        {running ? 'Running…' : 'Run scripted evals'}
      </button>
      {error === null ? null : <ErrorState message={error} />}
    </div>
  )
}
