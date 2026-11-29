import { MAX_ATTEMPTS } from '../cases/caseLimits'
import { UnreachableError } from '../errors'

import type { Logger } from '../logger'
import type { CaseRouteOutcome, CaseRouter, ClaimedCase } from '../cases/caseRouter'
import type { CaseQueue } from './caseQueue'

/**
 * Claims one case at a time and routes it. A case whose router throws keeps its lease until it expires, so
 * another claim picks it up later (and `attempts` limits how often); the processor never marks it failed.
 * `CASE_LEASE_MS` (180 s) is longer than `AGENT_TIMEOUT_MS` (60 s), so a single routing never outlives its lease
 * and the lease needs no renewal.
 */
export class CaseProcessor {
  constructor(
    private readonly _queue: CaseQueue,
    private readonly _router: CaseRouter,
    private readonly _logger: Logger,
  ) {}

  /**
   * Claims and handles at most one case.
   * @returns whether a case was claimed, so the caller can poll again at once
   */
  public async processNext(): Promise<boolean> {
    const claimed = await this._queue.claimNext()
    if (claimed === undefined) return false
    if (claimed.attempts > MAX_ATTEMPTS) {
      await this._queue.escalateExhausted(claimed)
      this._logger.warn({ caseId: claimed.caseId, attempts: claimed.attempts }, 'Case escalated: too many attempts')
      return true
    }
    await this._route(claimed)
    return true
  }

  private async _route(claimed: ClaimedCase): Promise<void> {
    try {
      this._logOutcome(claimed, await this._router.routeCase(claimed))
    } catch (err) {
      this._logger.error({ err, caseId: claimed.caseId }, 'Routing failed, the case is claimable after its lease')
    }
  }

  private _logOutcome(claimed: ClaimedCase, outcome: CaseRouteOutcome): void {
    const bindings = { caseId: claimed.caseId, outcome: outcome.type }
    switch (outcome.type) {
      case 'caseProposed':
        this._logger.info({ ...bindings, proposalId: outcome.proposalId }, 'Case proposed')
        return
      case 'caseEscalated':
        this._logger.info({ ...bindings, reason: outcome.reason }, 'Case escalated')
        return
      case 'caseLeaseLost':
        this._logger.warn(bindings, 'Case lease lost: another case processor took the case over')
        return
      default:
        throw new UnreachableError(`Unhandled route outcome: ${JSON.stringify(outcome satisfies never)}`)
    }
  }
}
