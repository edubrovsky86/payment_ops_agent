import type { Clock } from '../clock'
import type { CaseWork } from './case-processor-loop'

/**
 * How long the loop may go without starting a poll before it counts as stuck. Above the longest normal gap: one
 * case with a model call (`AGENT_TIMEOUT_MS`, 60 s) plus routing and the poll wait.
 */
export const STALL_AFTER_MS = 120_000

/**
 * Whether the loop is stuck: its last poll started more than `STALL_AFTER_MS` ago. A failing poll (database down)
 * still counts as a poll, so an outage does not make the process look stuck and get it restarted.
 */
export function isStalled(lastPollAt: Date, now: Date): boolean {
  return now.getTime() - lastPollAt.getTime() > STALL_AFTER_MS
}

/** Records when the loop last started a poll. Starts as "just now", so a process is healthy while it boots. */
export class Heartbeat {
  constructor(private readonly _clock: Clock) {
    this._lastPollAt = _clock.now()
  }

  /** Wraps the processor so every poll records a beat before it runs. */
  public around(work: CaseWork): CaseWork {
    return {
      processNext: (): Promise<boolean> => {
        this._lastPollAt = this._clock.now()
        return work.processNext()
      },
    }
  }

  public isStalled(): boolean {
    return isStalled(this._lastPollAt, this._clock.now())
  }

  private _lastPollAt: Date
}
