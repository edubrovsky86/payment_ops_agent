import { randomUUID } from 'node:crypto'

import { withTransaction } from '../../db'
import { z } from 'zod'

import { EvalConfig, EvalScenario } from '../../types/evalApi'
import { NotFoundError } from '../../errors'
import { FixtureCategory } from '../fixtures'
import { NO_MODEL } from './evalRunResult'
import {
  byCategorySchema,
  storedGradesSchema,
  storedOutcomeSchema,
  type StoredEvalBatch,
  type StoredEvalResult,
  type StoredEvalRun,
} from './storedEvalRun'

import type { Insertable, Selectable, Transaction } from 'kysely'
import type { Database } from '../../db'
import type { DB, EvalResults, EvalRuns } from '../../db/schema'
import type { ConfigRun, EvalBatch, FixtureResult } from './evalRunResult'

/** The `eval_runs` and `eval_results` tables in Postgres. Rows are only added. */
export class EvalRunRepository {
  constructor(private readonly _db: Database) {}

  /** Stores both configurations of a batch and every fixture result in one transaction. */
  public async save(batch: EvalBatch): Promise<void> {
    await withTransaction(this._db, async (trx) => {
      await this._saveConfig(trx, batch, batch.rulesOnly)
      await this._saveConfig(trx, batch, batch.rulesAndAgent)
    })
  }

  /** The most recent run of a configuration in a scenario, or undefined before the first. */
  public async latestRun(config: EvalConfig, scenario: EvalScenario): Promise<StoredEvalRun | undefined> {
    const row = await this._db
      .selectFrom('eval_runs')
      .selectAll()
      .where('config', '=', config)
      .where('scenario', '=', scenario)
      .orderBy('started_at', 'desc')
      .orderBy('id')
      .limit(1)
      .executeTakeFirst()
    return row === undefined ? undefined : this._withResults(row)
  }

  /** The most recent batch of a scenario, or undefined before the first. */
  public async latestBatch(scenario: EvalScenario): Promise<StoredEvalBatch | undefined> {
    const latest = await this._db
      .selectFrom('eval_runs')
      .select('batch_id')
      .where('scenario', '=', scenario)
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

  private async _saveConfig(trx: Transaction<DB>, batch: EvalBatch, run: ConfigRun): Promise<void> {
    const id = randomUUID()
    const { score, usage } = run
    await trx
      .insertInto('eval_runs')
      .values({
        id,
        batch_id: batch.batchId,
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
        agent_cases: usage.agentCases,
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

function toStoredRun(row: Selectable<EvalRuns>, results: readonly StoredEvalResult[]): StoredEvalRun {
  return {
    id: row.id,
    batchId: row.batch_id,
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
    agentCases: row.agent_cases,
    latencyMsTotal: row.latency_ms_total,
    results,
  }
}
