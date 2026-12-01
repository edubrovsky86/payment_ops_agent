'use client'

import { assertNever } from '../../../contract/errors/appErrors'
import { Box } from '../../components/primitives/Box'
import { Button } from '../../components/primitives/Button'
import { Text } from '../../components/primitives/Text'
import { useLoadDemoBatch } from '../useLoadDemoBatch'
import styles from './DemoBatchControl.module.css'
import { DemoBatchStateType } from '../demoBatchState'

import type { DemoBatchState } from '../demoBatchState'

/** The "Load demo batch" button, its progress and the message of the open-case guard. */
export function DemoBatchControl() {
  const { state, load, disabled } = useLoadDemoBatch()

  return (
    <Box className={styles.control}>
      <Button type="button" variant="primary" disabled={disabled} onClick={load}>
        {state.type === DemoBatchStateType.Loading ? 'Loading demo batch…' : 'Load demo batch'}
      </Button>
      <Text className={styles.environment}>Demo environment: rails and data are simulated.</Text>
      <DemoBatchMessage state={state} />
    </Box>
  )
}

function DemoBatchMessage({ state }: { state: DemoBatchState }) {
  switch (state.type) {
    case DemoBatchStateType.Idle:
    case DemoBatchStateType.Loading:
      return null
    case DemoBatchStateType.Loaded:
      return (
        <Text role="status">
          Created {state.result.paymentsCreated} payments. The simulated rails answer within seconds and the cases
          appear as they do.
        </Text>
      )
    case DemoBatchStateType.Refused:
      return (
        <Text role="alert" className={styles.refused}>
          {state.message}
        </Text>
      )
    case DemoBatchStateType.Failed:
      return <Text role="alert">{state.message}</Text>
    default:
      return assertNever(state)
  }
}
