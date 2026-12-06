'use client'

import { assertNever } from '../../../../contract/errors/assert-never'
import { Button } from '../../../components/ui/button'
import { AlertRegion } from '../../../components/ui/alert-region'
import { StatusRegion } from '../../../components/ui/status-region'
import { cn } from '../../../components/ui/class-names'
import { useLoadDemoBatch } from '../use-load-demo-batch'
import { DemoBatchOutcomeType, type DemoBatchOutcome } from '../demo-batch-outcome'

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

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" disabled={disabled} onClick={load}>
        {isLoading ? 'Loading demo batch…' : 'Load demo batch'}
      </Button>
      <p className="text-sm text-muted">Demo environment: rails and data are simulated.</p>
      <StatusRegion>{message.status}</StatusRegion>
      <AlertRegion className={cn(message.refused && 'font-semibold text-warning-fg')}>{message.alert}</AlertRegion>
    </div>
  )
}
