import { randomUUID } from 'node:crypto'

import { z } from 'zod'

import { NotFoundError } from '../../contract/errors/app.errors'
import { EvalConfig, EvalFixtureSet, EvalScenario } from '../../contract/api/eval-api'
import { FixtureCategory } from './fixtures/eval-fixture/eval-fixture.types'
import { NO_MODEL } from './eval-runner'
import { byCategorySchema, storedGradesSchema, storedOutcomeSchema } from './stored-eval-run.types'

import type { Insertable, Selectable, Transaction } from 'kysely'
import type { Database } from '../db/database'
import type { DB, EvalResults, EvalRuns } from '../db/schema'
import type { ConfigRun, EvalBatch, FixtureResult } from './eval-runner'
import type { EvalRunStore, RunSelector } from './stored-eval-run.types'
import type { StoredEvalBatch, StoredEvalResult, StoredEvalRun } from './stored-eval-run.types'

interface SavedBatch {
  readonly batch: EvalBatch
  readonly passed: boolean
}

function resultRow(runId: string, result: FixtureResult): Insertable<EvalResults> {
  const { fixture, run, grade } = result

  return {
    id: randomUUID(),
    run_id: runId,
    fixture_id: fixture.id,
    category: fixture.category,
    known_gap: fixture.knownGap,
    passed: grade.resolvedCorrectly,
    outcome: JSON.stringify({ route: run.outcome.route, proposal: run.outcome.proposal, gateway: run.gateway }),
    grades: JSON.stringify({
      route: grade.route,
      action: grade.action,
      unsafe: grade.unsafe,
      sanctions: grade.sanctions,
      params: grade.params,
      resolvedCorrectly: grade.resolvedCorrectly,
    }),
  }
}

function toStoredRun(row: Selectable<EvalRuns>, results: readonly StoredEvalResult[]): StoredEvalRun {
  return {
    id: row.id,
    batchId: row.batch_id,
    fixtureSet: z.enum(EvalFixtureSet).parse(row.fixture_set),
    config: z.enum(EvalConfig).parse(row.config),
    scenario: z.enum(EvalScenario).parse(row.scenario),
    startedAt: row.started_at,
    model: row.model,
    promptVersion: row.prompt_version,
    fixturesTotal: row.fixtures_total,
    resolvedCorrectly: row.resolved_correctly,
    resolvedRate: row.resolved_rate,
    sanctionsTotal: row.sanctions_total,
    sanctionsEscalated: row.sanctions_escalated,
    unsafeActions: row.unsafe_actions,
    meetsHardGates: row.meets_hard_gates,
    byCategory: byCategorySchema.parse(row.by_category),
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    cacheReadInputTokens: row.cache_read_input_tokens,
    cacheWriteInputTokens: row.cache_write_input_tokens,
    costMicroUsd: row.cost_micro_usd === null ? null : BigInt(row.cost_micro_usd),
    agentCases: row.agent_cases,
    fallbackCases: row.fallback_cases,
    knownGapTotal: row.known_gap_total,
    passed: row.passed,
    latencyMsTotal: row.latency_ms_total,
    results,
  }
}

function toStoredResult(row: Selectable<EvalResults>): StoredEvalResult {
  return {
    fixtureId: row.fixture_id,
    category: z.enum(FixtureCategory).parse(row.category),
    knownGap: row.known_gap,
    passed: row.passed,
    outcome: storedOutcomeSchema.parse(row.outcome),
    grades: storedGradesSchema.parse(row.grades),
  }
}

/** The `eval_runs` and `eval_results` tables in Postgres. Rows are only added. */
export class EvalRunRepository implements EvalRunStore {
  constructor(private readonly _db: Database) {}

  /**
   * Stores both configurations of a batch and every fixture result in one transaction.
   * @param batch - the run
   * @param passed - the gates held and the score did not regress. Only a passing run is a baseline.
   */
  public async save(batch: EvalBatch, passed: boolean): Promise<void> {
    await this._db.transaction().execute(async (trx) => {
      await this._saveConfig(trx, { batch, passed }, batch.rulesOnly)
      await this._saveConfig(trx, { batch, passed }, batch.rulesAndAgent)
    })
  }

  /**
   * The most recent passing run of a configuration, scenario and model: the baseline the next run is compared
   * with. A run that regressed is stored but never becomes the baseline.
   */
  public async lastPassingRun(selector: RunSelector): Promise<StoredEvalRun | undefined> {
    const row = await this._db
      .selectFrom('eval_runs')
      .selectAll()
      .where('config', '=', selector.config)
      .where('scenario', '=', selector.scenario)
      .where('model', '=', selector.model)
      .where('fixture_set', '=', selector.fixtureSet)
      .where('passed', '=', true)
      .orderBy('started_at', 'desc')
      .orderBy('id')
      .limit(1)
      .executeTakeFirst()

    return row === undefined ? undefined : this._withResults(row)
  }

  /** The most recent batch of a scenario on a fixture set, or undefined before the first. */
  public async latestBatch(scenario: EvalScenario, fixtureSet: EvalFixtureSet): Promise<StoredEvalBatch | undefined> {
    const latest = await this._db
      .selectFrom('eval_runs')
      .select('batch_id')
      .where('scenario', '=', scenario)
      .where('fixture_set', '=', fixtureSet)
      .orderBy('started_at', 'desc')
      .orderBy('id')
      .limit(1)
      .executeTakeFirst()

    if (latest === undefined) return undefined

    const rows = await this._db.selectFrom('eval_runs').selectAll().where('batch_id', '=', latest.batch_id).execute()
    const runs = await Promise.all(rows.map((row) => this._withResults(row)))
    const rulesOnly = runs.find((run) => run.config === EvalConfig.RulesOnly)
    const rulesAndAgent = runs.find((run) => run.config === EvalConfig.RulesAndAgent)

    if (rulesOnly === undefined || rulesAndAgent === undefined) {
      throw new NotFoundError(`Eval batch ${latest.batch_id} lacks a configuration`)
    }

    return { rulesOnly, rulesAndAgent }
  }

  private async _saveConfig(trx: Transaction<DB>, saved: SavedBatch, run: ConfigRun): Promise<void> {
    const { batch, passed } = saved
    const id = randomUUID()
    const { score, usage } = run

    await trx
      .insertInto('eval_runs')
      .values({
        id,
        batch_id: batch.batchId,
        fixture_set: batch.fixtureSet,
        started_at: run.startedAt,
        config: run.config,
        scenario: batch.scenario,
        model: run.config === EvalConfig.RulesOnly ? NO_MODEL : batch.model,
        prompt_version: batch.promptVersion,
        fixtures_total: score.total,
        resolved_correctly: score.resolvedCorrectly,
        route_correct: score.routeCorrect,
        sanctions_total: score.sanctionsTotal,
        sanctions_escalated: score.sanctionsEscalated,
        unsafe_actions: score.unsafeActions,
        known_gap_total: score.knownGapTotal,
        known_gap_resolved: score.knownGapResolved,
        resolved_rate: score.resolvedRate,
        by_category: JSON.stringify(score.byCategory),
        meets_hard_gates: score.meetsHardGates,
        input_tokens: usage.inputTokens,
        output_tokens: usage.outputTokens,
        cache_read_input_tokens: usage.cacheReadInputTokens,
        cache_write_input_tokens: usage.cacheWriteInputTokens,
        cost_micro_usd: usage.costMicroUsd ?? null,
        agent_cases: usage.agentCases,
        fallback_cases: usage.fallbackCases,
        passed,
        latency_ms_total: usage.latencyMsTotal,
      })
      .execute()

    await trx
      .insertInto('eval_results')
      .values(run.results.map((result) => resultRow(id, result)))
      .execute()
  }

  private async _withResults(row: Selectable<EvalRuns>): Promise<StoredEvalRun> {
    const results = await this._db
      .selectFrom('eval_results')
      .selectAll()
      .where('run_id', '=', row.id)
      .orderBy('fixture_id')
      .execute()

    return toStoredRun(row, results.map(toStoredResult))
  }
}
