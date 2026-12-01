import { setTimeout as sleep } from 'node:timers/promises'

import { MAX_ATTEMPTS } from '../cases/caseStore'
import { UnreachableError } from '../errors'
import { CaseRouteOutcomeType } from '../cases/caseRouter'

import type { Logger } from '../logger'
import type { CaseRouteOutcome, CaseRouter, ClaimedCase } from '../cases/caseRouter'

/** Fast enough for the demo, light on the database (docs/domain.md). */
export const CASE_POLL_INTERVAL_MS = 2_000

/** Random extra wait so several case processors do not poll in step (docs/domain.md). */
export const CASE_POLL_JITTER_MS = 500

const ATTEMPTS_EXCEEDED_REASON = 'Attempts exceeded MAX_ATTEMPTS: the case was claimed again after every lease expired'

/** The case queue a case processor claims from. `PostgresCaseQueue` implements it; unit tests pass a mock. */
export interface CaseQueue {
  /** Claims the next case that can be claimed, or `undefined` when there is none. */
  claimNext(): Promise<ClaimedCase | undefined>
  /** Ends the lease of a claimed case so it can be claimed again at once. `false` when the lease was lost. */
  release(claimed: ClaimedCase): Promise<boolean>
  /**
   * Moves a claimed case to `escalated` and records why, in one transaction.
   * @returns `false` when the lease was lost: nothing was written
   */
  escalate(claimed: ClaimedCase, reason: string): Promise<boolean>
}

/** One unit of polling work. `CaseProcessor` implements it; the loop's unit tests pass a mock. */
export interface CaseWork {
  /** Claims and handles at most one case. @returns whether a case was claimed */
  processNext(): Promise<boolean>
}

/**
 * Claims one case at a time and routes it. A case whose router throws is released, so the next claim takes it
 * again at once (and `attempts` limits how often); the processor never marks it failed.
 * `CASE_LEASE_MS` (180 s) is longer than `AGENT_TIMEOUT_MS` (60 s), so a single routing never outlives its lease
 * and the lease needs no renewal.
 */
export class CaseProcessor implements CaseWork {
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

    this._inFlight = claimed

    try {
      await this._handle(claimed)
    } finally {
      this._inFlight = undefined
    }

    return true
  }

  /** Ends the lease of the case being handled, if any, so another case processor can take it at once. */
  public async releaseInFlight(): Promise<void> {
    const claimed = this._inFlight
    if (claimed !== undefined) await this._release(claimed)
  }

  private async _handle(claimed: ClaimedCase): Promise<void> {
    if (claimed.attempts > MAX_ATTEMPTS) await this._escalateExhausted(claimed)
    else await this._route(claimed)
  }

  private async _escalateExhausted(claimed: ClaimedCase): Promise<void> {
    const bindings = { caseId: claimed.caseId, attempts: claimed.attempts }
    if (await this._queue.escalate(claimed, ATTEMPTS_EXCEEDED_REASON)) {
      this._logger.warn(bindings, 'Case escalated: too many attempts')
    } else {
      this._logger.warn(bindings, 'Case lease lost before the case could be escalated')
    }
  }

  private async _route(claimed: ClaimedCase): Promise<void> {
    try {
      this._logOutcome(claimed, await this._router.routeCase(claimed))
    } catch (err) {
      this._logger.error({ err, caseId: claimed.caseId }, 'Routing failed, releasing the case')
      await this._release(claimed)
    }
  }

  private async _release(claimed: ClaimedCase): Promise<void> {
    try {
      const released = await this._queue.release(claimed)
      this._logger.info({ caseId: claimed.caseId, released }, 'Case released')
    } catch (err) {
      this._logger.warn({ err, caseId: claimed.caseId }, 'Releasing the case failed, it is claimable after its lease')
    }
  }

  private _logOutcome(claimed: ClaimedCase, outcome: CaseRouteOutcome): void {
    const bindings = { caseId: claimed.caseId, outcome: outcome.type }
    switch (outcome.type) {
      case CaseRouteOutcomeType.CaseProposed:
        this._logger.info({ ...bindings, proposalId: outcome.proposalId }, 'Case proposed')
        return
      case CaseRouteOutcomeType.CaseEscalated:
        this._logger.info({ ...bindings, reason: outcome.reason }, 'Case escalated')
        return
      case CaseRouteOutcomeType.CaseLeaseLost:
        this._logger.warn(bindings, 'Case lease lost: another case processor took the case over')
        return
      default:
        throw new UnreachableError(`Unhandled route outcome: ${JSON.stringify(outcome satisfies never)}`)
    }
  }

  private _inFlight: ClaimedCase | undefined
}

/**
 * Polls for cases until `stop` aborts. After a claimed case it polls again at once; when the queue is empty it
 * waits the interval plus jitter. A failing poll is logged and retried after the same wait. Returns once the
 * case in flight (if any) is done.
 */
export async function runCaseProcessorLoop(processor: CaseWork, stop: AbortSignal, logger: Logger): Promise<void> {
  while (!stop.aborted) {
    if (await pollOnce(processor, logger)) continue
    await waitOrStop(stop)
  }
}

/**
 * The wait before the next poll: the interval plus up to the jitter.
 * @param random - a number in [0, 1), `Math.random` in production
 */
export function nextPollDelayMs(random: number): number {
  return CASE_POLL_INTERVAL_MS + Math.floor(random * CASE_POLL_JITTER_MS)
}

async function pollOnce(processor: CaseWork, logger: Logger): Promise<boolean> {
  try {
    return await processor.processNext()
  } catch (err) {
    logger.error({ err }, 'Case poll failed')
    return false
  }
}

async function waitOrStop(stop: AbortSignal): Promise<void> {
  try {
    await sleep(nextPollDelayMs(Math.random()), undefined, { signal: stop })
  } catch {
    // aborted by the stop signal: the loop ends
  }
}
