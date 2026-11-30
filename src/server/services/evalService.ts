import { AppError, ConflictError, UnreachableError } from '../../errors'
import { EvalScenario } from '../../types/evalApi'
import { FixtureCategory } from '../../evals/fixtures'

import type { EvalBatch } from '../../evals/runner'
import type { EvalRunRepository, StoredEvalBatch, StoredEvalRun } from '../../evals/runner'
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

/** A scripted run is a few milliseconds of work. A minute means something is stuck. */
export const MOCK_EVAL_TIMEOUT_MS = 60_000

const PERCENT = 100
const GATEWAY_TIMEOUT_STATUS = 504

/** Reads stored eval runs and starts scripted ones, one at a time. */
export class EvalService implements EvalViews {
  constructor(
    private readonly _repository: Pick<EvalRunRepository, 'save' | 'latestBatch'>,
    private readonly _runMock: MockEvalRunner,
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
    if (this._running) throw new ConflictError('An eval run is already in progress')
    this._running = true
    try {
      const batch = await withTimeout(this._runMock(request.scenario), MOCK_EVAL_TIMEOUT_MS)
      await this._repository.save(batch)
    } finally {
      this._running = false
    }
    const stored = await this._repository.latestBatch(request.scenario)
    if (stored === undefined) throw new UnreachableError('A saved eval batch was not found')
    return toEvalRun(stored)
  }

  private async _latestOf(scenario: EvalScenario): Promise<EvalRun | null> {
    const stored = await this._repository.latestBatch(scenario)
    return stored === undefined ? null : toEvalRun(stored)
  }

  private _running = false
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
