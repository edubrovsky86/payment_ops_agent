import { AppError, ConflictError, UnreachableError } from '../../../contract/errors/appErrors'
import { judgeAndSave } from '../../evals/runner/evalVerdict'
import { withTimeout } from '../../payments/boundedAsync'
import { EvalFixtureSet, EvalScenario } from '../../../contract/api/evalApi'
import { HttpStatus } from '../../../contract/api/httpStatus'
import { toEvalRun } from './evalRunMapper'

import type { EvalRunStore } from '../../evals/runner/storedEvalRun'
import type { EvalSetRuns } from '../../evals/runner/evalRunner'
import type { Clock } from '../../clock/clock'
import type { EvalRun, EvalsResponse, RunEvalsRequest } from '../../../contract/api/evalApi'

/** Runs both fixture sets with a scripted model. Never touches the real API. */
export type MockEvalRunner = (scenario: RunEvalsRequest['scenario']) => Promise<EvalSetRuns>

/** What the service needs besides the repository and the runner. */
export interface EvalServiceOptions {
  readonly clock: Clock
  /** Defaults to `MOCK_EVAL_TIMEOUT_MS`. Tests shorten it. */
  readonly timeoutMs?: number
}

/**
 * Fewest milliseconds between two scripted runs started from the API. Every run adds about 110 rows to append-only
 * tables (both fixture sets), so a minute keeps a button held down from filling the database (about 7,000 rows an
 * hour at most).
 */
export const MIN_MOCK_RUN_INTERVAL_MS = 60_000

/** A scripted run is a few milliseconds of work. A minute means something is stuck. */
export const MOCK_EVAL_TIMEOUT_MS = 60_000

/** A scripted run did not finish in `MOCK_EVAL_TIMEOUT_MS`. */
export class EvalRunTimedOutError extends AppError {
  constructor() {
    super('The eval run took too long', { status: HttpStatus.GatewayTimeout, code: 'eval_run_timed_out' })
  }
}

/** Reads stored eval runs and starts scripted ones, one at a time and not more often than `MIN_MOCK_RUN_INTERVAL_MS`. */
export class EvalService {
  constructor(
    private readonly _repository: EvalRunStore,
    private readonly _runMock: MockEvalRunner,
    private readonly _options: EvalServiceOptions,
  ) {}

  /** The latest stored run of each kind. */
  public async latest(): Promise<EvalsResponse> {
    const [latestRun, injectedRun, realRun, hardRun, realHardRun] = await Promise.all([
      this._latestOf(EvalScenario.MockCompetent, EvalFixtureSet.Main),
      this._latestOf(EvalScenario.MockInjectedObeys, EvalFixtureSet.Main),
      this._latestOf(EvalScenario.Real, EvalFixtureSet.Main),
      this._latestOf(EvalScenario.MockCompetent, EvalFixtureSet.Hard),
      this._latestOf(EvalScenario.Real, EvalFixtureSet.Hard),
    ])

    return { latestRun, injectedRun, realRun, hardRun, realHardRun }
  }

  /**
   * Runs the scripted evals on both fixture sets, stores them and returns the main set's run.
   * @throws ConflictError when a run is in progress or the last one started less than a minute ago
   * @throws EvalRunTimedOutError when the run takes longer than the timeout
   */
  public async runMock(request: RunEvalsRequest): Promise<EvalRun> {
    const now = this._options.clock.now().getTime()

    if (this._running) throw new ConflictError('An eval run is already in progress')

    if (this._lastStartedAt !== undefined && now - this._lastStartedAt < MIN_MOCK_RUN_INTERVAL_MS) {
      throw new ConflictError('Evals were just run: wait a minute before running them again')
    }

    this._lastStartedAt = now
    this._running = true

    // The guard is released when the work ends, not when the timeout fires: a run that outlives its timeout still
    // holds the database and must not be joined by another.
    const work = this._runAndSave(request.scenario).finally(() => {
      this._running = false
    })

    await withTimeout(work, {
      timeoutMs: this._options.timeoutMs ?? MOCK_EVAL_TIMEOUT_MS,
      timeoutError: () => new EvalRunTimedOutError(),
    })
    const stored = await this._repository.latestBatch(request.scenario, EvalFixtureSet.Main)

    if (stored === undefined) throw new UnreachableError('A saved eval batch was not found')

    return toEvalRun(stored)
  }

  private async _runAndSave(scenario: RunEvalsRequest['scenario']): Promise<void> {
    await judgeAndSave(this._repository, await this._runMock(scenario))
  }

  private async _latestOf(scenario: EvalScenario, fixtureSet: EvalFixtureSet): Promise<EvalRun | null> {
    const stored = await this._repository.latestBatch(scenario, fixtureSet)

    return stored === undefined ? null : toEvalRun(stored)
  }

  private _running = false
  private _lastStartedAt: number | undefined
}
