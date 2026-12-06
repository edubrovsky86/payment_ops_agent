'use client'

import { ErrorState } from '../../../components/states/error-state'
import { AlertRegion } from '../../../components/ui/alert-region'
import { Button } from '../../../components/ui/button'
import { StatusRegion } from '../../../components/ui/status-region'
import { RunOutcomeType, useRunMockEvals, type RunOutcome } from './use-run-mock-evals'

/** What the status region says: the run in progress, or that it finished. A failure goes to the alert instead. */
function runStatus(running: boolean, outcome: RunOutcome): string {
  if (running) return 'Running the scripted evals.'

  return outcome.type === RunOutcomeType.Finished ? 'Scripted evals finished.' : ''
}

/** Runs the scripted evals again. The real model is never started from the page. */
export function RunMockEvalsButton() {
  const { running, outcome, run } = useRunMockEvals()

  return (
    <div className="grid justify-items-start gap-2">
      <Button type="button" variant="primary" onClick={run} disabled={running}>
        {running ? 'Running…' : 'Run scripted evals'}
      </Button>
      <StatusRegion className="sr-only">{runStatus(running, outcome)}</StatusRegion>
      <AlertRegion>
        {outcome.type === RunOutcomeType.Failed ? <ErrorState message={outcome.message} /> : null}
      </AlertRegion>
    </div>
  )
}
