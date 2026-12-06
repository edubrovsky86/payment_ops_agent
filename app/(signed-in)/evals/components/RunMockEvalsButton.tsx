'use client'

import { ErrorState } from '../../../components/states/ErrorState'
import { AlertRegion } from '../../../components/ui/AlertRegion'
import { Button } from '../../../components/ui/Button'
import { StatusRegion } from '../../../components/ui/StatusRegion'
import { RunOutcomeType, useRunMockEvals, type RunOutcome } from './useRunMockEvals'

const RUN_LABEL = 'Run scripted evals'
const RUNNING_LABEL = 'Running…'

/** What the status region says: the run in progress, or that it finished. A failure goes to the alert instead. */
function runStatus(running: boolean, outcome: RunOutcome): string {
  if (running) return 'Running the scripted evals.'

  return outcome.type === RunOutcomeType.Finished ? 'Scripted evals finished.' : ''
}

/** Runs the scripted evals again. The real model is never started from the page. */
export function RunMockEvalsButton() {
  const { running, outcome, run } = useRunMockEvals()
  const buttonLabel = running ? RUNNING_LABEL : RUN_LABEL
  const status = runStatus(running, outcome)

  const failure = outcome.type === RunOutcomeType.Failed ? <ErrorState message={outcome.message} /> : null

  return (
    <div className="grid justify-items-start gap-2">
      <Button type="button" variant="primary" onClick={run} disabled={running}>
        {buttonLabel}
      </Button>
      <StatusRegion className="sr-only">{status}</StatusRegion>
      <AlertRegion>{failure}</AlertRegion>
    </div>
  )
}
