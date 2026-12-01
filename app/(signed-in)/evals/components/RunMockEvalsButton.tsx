'use client'

import { Button } from '../../../components/ui/Button'
import { RunOutcomeType, useRunMockEvals } from './useRunMockEvals'

/** Runs the scripted evals again. The real model is never started from the page. */
export function RunMockEvalsButton() {
  const { running, outcome, run } = useRunMockEvals()

  return (
    <div className="grid justify-items-start gap-2">
      <Button type="button" variant="primary" onClick={run} disabled={running}>
        {running ? 'Running…' : 'Run scripted evals'}
      </Button>
      <p role="status" className="sr-only">
        {running
          ? 'Running the scripted evals.'
          : outcome.type === RunOutcomeType.Finished
            ? 'Scripted evals finished.'
            : ''}
      </p>
      {/* Always present, so the message is announced when it appears; while empty it takes no room in the grid. */}
      <div role="alert" className="empty:absolute">
        {outcome.type === RunOutcomeType.Failed ? (
          // ErrorState's look without its own alert role: this region is the alert.
          <div className="rounded-md border border-danger bg-surface p-4 text-danger-fg">
            <p>{outcome.message}</p>
          </div>
        ) : null}
      </div>
    </div>
  )
}
