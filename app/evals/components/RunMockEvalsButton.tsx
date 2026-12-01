'use client'

import { ErrorState } from '../../components/ErrorState'
import { Box } from '../../components/primitives/Box'
import { Button } from '../../components/primitives/Button'
import { useRunMockEvals } from './useRunMockEvals'
import styles from './RunMockEvalsButton.module.css'

/** Runs the scripted evals again. The real model is never started from the page. */
export function RunMockEvalsButton() {
  const { running, error, run } = useRunMockEvals()

  return (
    <Box className={styles.wrapper}>
      <Button type="button" variant="primary" onClick={run} disabled={running}>
        {running ? 'Running…' : 'Run scripted evals'}
      </Button>
      {error === null ? null : <ErrorState message={error} />}
    </Box>
  )
}
