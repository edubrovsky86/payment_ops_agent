'use client'

import { assertNever } from '../../../../contract/errors/assertNever'
import { Button } from '../../../components/ui/Button'
import { AlertRegion } from '../../../components/ui/AlertRegion'
import { StatusRegion } from '../../../components/ui/StatusRegion'
import { cn } from '../../../components/ui/classNames'
import { useLoadDemoBatch } from '../useLoadDemoBatch'
import { DemoBatchOutcomeType, type DemoBatchOutcome } from '../demoBatchOutcome'

const LOAD_LABEL = 'Load demo batch'
const LOADING_LABEL = 'Loading demo batch…'
const DEMO_NOTE = 'Demo environment: rails and data are simulated.'

/** The text of each region for an outcome. A refusal by the guard is a warning, not an error. */
function describe(outcome: DemoBatchOutcome): { status: string; alert: string; refused: boolean } {
  switch (outcome.type) {
    case DemoBatchOutcomeType.Idle:
      return { status: '', alert: '', refused: false }
    case DemoBatchOutcomeType.Loaded:
      return {
        status: `Created ${outcome.result.paymentsCreated} payments. The simulated rails answer within seconds and the cases appear as they do.`,
        alert: '',
        refused: false,
      }
    case DemoBatchOutcomeType.Refused:
      return { status: '', alert: outcome.message, refused: true }
    case DemoBatchOutcomeType.Failed:
      return { status: '', alert: outcome.message, refused: false }
    default:
      return assertNever(outcome)
  }
}

/** The "Load demo batch" button, its progress and the message of the open-case guard. */
export function DemoBatchControl() {
  const { outcome, isLoading, load, disabled } = useLoadDemoBatch()
  const message = describe(outcome)
  const buttonLabel = isLoading ? LOADING_LABEL : LOAD_LABEL
  const alertClassName = cn(message.refused && 'font-semibold text-warning-fg')

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" disabled={disabled} onClick={load}>
        {buttonLabel}
      </Button>
      <p className="text-sm text-muted">{DEMO_NOTE}</p>
      <StatusRegion>{message.status}</StatusRegion>
      <AlertRegion className={alertClassName}>{message.alert}</AlertRegion>
    </div>
  )
}
