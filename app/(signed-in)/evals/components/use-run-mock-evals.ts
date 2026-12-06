'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { describeError } from '../../../api-client/failed-call'
import { useApiClient } from '../../../api-client/use-api-client'
import { EvalScenario } from '../../../../contract/api/eval-api'

/** Tags of `RunOutcome`. */
export const RunOutcomeType = { NotRun: 'notRun', Finished: 'finished', Failed: 'failed' } as const

/** How the last run from this page ended. */
export type RunOutcome =
  | { readonly type: typeof RunOutcomeType.NotRun }
  | { readonly type: typeof RunOutcomeType.Finished }
  | { readonly type: typeof RunOutcomeType.Failed; readonly message: string }

/** What the run button shows. */
interface RunMockEvalsState {
  readonly running: boolean
  readonly outcome: RunOutcome
  readonly run: () => void
}

const NOT_RUN: RunOutcome = { type: RunOutcomeType.NotRun }

/**
 * Starts a scripted eval run from the browser, then refreshes the page so the new scores show. `running` stays true
 * until the refreshed page has rendered.
 */
export function useRunMockEvals(): RunMockEvalsState {
  const router = useRouter()
  const client = useApiClient()
  const [outcome, setOutcome] = useState<RunOutcome>(NOT_RUN)
  const [running, startTransition] = useTransition()

  const run = (): void => {
    setOutcome(NOT_RUN)

    startTransition(async () => {
      try {
        await client.runEvals({ scenario: EvalScenario.MockCompetent })
      } catch (caught) {
        startTransition(() => setOutcome({ type: RunOutcomeType.Failed, message: describeError(caught) }))

        return
      }

      // Updates after an `await` need their own transition to stay part of this one.
      startTransition(() => {
        setOutcome({ type: RunOutcomeType.Finished })
        router.refresh()
      })
    })
  }

  return { running, outcome, run }
}
