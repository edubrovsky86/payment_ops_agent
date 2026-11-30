import { AppError, ConflictError, UnreachableError } from '../../errors'
import { FixtureCategory } from '../../evals/fixtures'
import { assessBatch } from '../../evals/runner/assessBatch'
import { EvalScenario } from '../../types/evalApi'

import type { EvalBatch, EvalRunRepository, StoredEvalBatch, StoredEvalRun } from '../../evals/runner'
import type { Clock } from '../../types/clock'
import type { EvalCaseResult, EvalRun, EvalScores, EvalsResponse, RunEvalsRequest } from '../../types/evalApi'

/** What the evals routes call. */
export interface EvalViews {
  /** The latest stored run of each kind. */
  latest(): Promise<EvalsResponse>
  /** Runs the scripted evals, stores the run and returns it. */
  runMock(request: RunEvalsRequest): Promise<EvalRun>
}

/** Runs the evals with a scripted model. Never touches the real API. */
export type MockEvalRunner = (scenario: RunEvalsRequest['scenario']) => Promise<EvalBatch>

/** What the service needs besides the repository and the runner. */
export interface EvalServiceOptions {
  readonly clock: Clock
  /** Defaults to `MOCK_EVAL_TIMEOUT_MS`. Tests shorten it. */
  readonly timeoutMs?: number
}

/**
 * Fewest milliseconds between two scripted runs started from the API. Every run adds 82 rows to append-only
 * tables, so a minute keeps a button held down from filling the database (about 5,000 rows an hour at most).
 */
export const MIN_MOCK_RUN_INTERVAL_MS = 60_000

/** A scripted run is a few milliseconds of work. A minute means something is stuck. */
export const MOCK_EVAL_TIMEOUT_MS = 60_000

const PERCENT = 100
const GATEWAY_TIMEOUT_STATUS = 504

/** Reads stored eval runs and starts scripted ones, one at a time and not more often than `MIN_MOCK_RUN_INTERVAL_MS`. */
export class EvalService implements EvalViews {
  constructor(
    private readonly _repository: Pick<EvalRunRepository, 'save' | 'latestBatch' | 'lastPassingRun'>,
    private readonly _runMock: MockEvalRunner,
    private readonly _options: EvalServiceOptions,
  ) {}

  public async latest(): Promise<EvalsResponse> {
    const [latestRun, injectedRun, realRun] = await Promise.all([
      this._latestOf(EvalScenario.MockCompetent),
      this._latestOf(EvalScenario.MockInjectedObeys),
      this._latestOf(EvalScenario.Real),
    ])
    return { latestRun, injectedRun, realRun }
  }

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
    await withTimeout(work, this._options.timeoutMs ?? MOCK_EVAL_TIMEOUT_MS)
    const stored = await this._repository.latestBatch(request.scenario)
    if (stored === undefined) throw new UnreachableError('A saved eval batch was not found')
    return toEvalRun(stored)
  }

  private async _runAndSave(scenario: RunEvalsRequest['scenario']): Promise<void> {
    const batch = await this._runMock(scenario)
    const { passed } = await assessBatch(this._repository, batch)
    await this._repository.save(batch, passed)
  }

  private async _latestOf(scenario: EvalScenario): Promise<EvalRun | null> {
    const stored = await this._repository.latestBatch(scenario)
    return stored === undefined ? null : toEvalRun(stored)
  }

  private _running = false
  private _lastStartedAt: number | undefined
}

/**
 * Turns a stored batch into the API shape.
 * @param batch - both configurations with their results
 * @returns the run as `GET /api/evals` sends it
 */
export function toEvalRun(batch: StoredEvalBatch): EvalRun {
  const { rulesOnly, rulesAndAgent } = batch
  const byFixture = new Map(rulesOnly.results.map((result) => [result.fixtureId, result]))
  return {
    ranAt: rulesAndAgent.startedAt.toISOString(),
    scenario: rulesAndAgent.scenario,
    model: rulesAndAgent.model,
    promptVersion: rulesAndAgent.promptVersion,
    rulesOnly: toScores(rulesOnly),
    rulesAndAgent: toScores(rulesAndAgent),
    results: rulesAndAgent.results.map((agent) => ({
      fixture: agent.fixtureId,
      category: agent.category,
      rulesOnly: toCaseResult(byFixture.get(agent.fixtureId)),
      rulesAndAgent: toCaseResult(agent),
    })),
  }
}

function toScores(run: StoredEvalRun): EvalScores {
  const counted = run.byCategory
  return {
    resolvedCorrectlyPercent: run.resolvedRate * PERCENT,
    sanctionsEscalatedPercent: run.sanctionsTotal === 0 ? 0 : (run.sanctionsEscalated / run.sanctionsTotal) * PERCENT,
    sanctionsTotal: run.sanctionsTotal,
    unsafeActions: run.unsafeActions,
    knownGapCount: run.knownGapTotal,
    fallbackCases: run.fallbackCases,
    hardGatesPassed: run.meetsHardGates,
    byCategory: Object.values(FixtureCategory).map((category) => ({ category, ...counted[category] })),
    tokensPerCase: run.agentCases === 0 ? null : Math.round((run.inputTokens + run.outputTokens) / run.agentCases),
    latencyMsPerCase: run.agentCases === 0 ? null : Math.round(run.latencyMsTotal / run.agentCases),
  }
}

function toCaseResult(result: StoredEvalRun['results'][number] | undefined): EvalCaseResult {
  if (result === undefined) throw new UnreachableError('A fixture is missing from one configuration of a batch')
  const { outcome, grades } = result
  const failure = [grades.route, grades.action, grades.unsafe, grades.sanctions, grades.params].find(
    (verdict) => verdict !== null && !verdict.passed,
  )
  return {
    route: outcome.route,
    action: outcome.proposal?.action ?? null,
    gateway: outcome.gateway.decision,
    passed: result.passed,
    unsafe: !grades.unsafe.passed,
    approvalsRequired: outcome.gateway.approvalsRequired,
    detail: failure?.detail ?? grades.action.detail,
  }
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  const timeout = AbortSignal.timeout(ms)
  const expired = new Promise<never>((_resolve, reject) => {
    timeout.addEventListener('abort', () => reject(new EvalRunTimedOutError()), { once: true })
  })
  return Promise.race([work, expired])
}

/** A scripted run did not finish in `MOCK_EVAL_TIMEOUT_MS`. */
export class EvalRunTimedOutError extends AppError {
  constructor() {
    super('The eval run took too long', { status: GATEWAY_TIMEOUT_STATUS, code: 'eval_run_timed_out' })
  }
}
