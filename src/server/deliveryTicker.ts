import type { Logger } from '../logger/logger'
import type { PaymentRecoveryService } from '../payments/recovery/paymentRecoveryService'
import type { DeliversDue } from '../rails/rail'

/** `Promise.allSettled` status of a promise that failed. */
const SETTLED_REJECTED = 'rejected'

/** How often the simulated rails deliver the events that are due. Without it simulated payments never settle. */
export const DELIVERY_INTERVAL_MS = 1_000

/**
 * Recovery runs every this many ticks (10 s). Its own age limits are 15 s and 30 s (`paymentRecoveryService.ts`), so
 * a faster run would only find nothing to do.
 */
export const RECOVERY_EVERY_TICKS = 10

/** What the ticker is built from. */
export interface DeliveryTickerDependencies {
  readonly rails: readonly DeliversDue[]
  readonly recovery: PaymentRecoveryService
  readonly logger: Logger
}

/**
 * The web process's clock for the simulated rails: every second it delivers the due events of each simulator, and
 * every `RECOVERY_EVERY_TICKS` ticks it repairs stuck payments. A failing step is logged and does not stop the
 * ticker. Ticks never overlap.
 */
export class DeliveryTicker {
  constructor(private readonly _deps: DeliveryTickerDependencies) {}

  /** Starts ticking. Does nothing when already started. */
  public start(): void {
    if (this._timer !== undefined || this._stopped) return
    this._scheduleNext()
  }

  /** Stops ticking and waits for the tick in progress. */
  public async stop(): Promise<void> {
    this._stopped = true
    clearTimeout(this._timer)
    this._timer = undefined
    await this._running
  }

  /**
   * Runs one tick now: delivers due events, and runs recovery when its turn has come. A tick already in progress
   * (from the timer or an earlier call) is joined, not repeated. Never rejects: a failure is logged.
   */
  public tick(): Promise<void> {
    this._running ??= this._runTick().finally(() => {
      this._running = undefined
    })

    return this._running
  }

  private async _runTick(): Promise<void> {
    try {
      this._ticks += 1
      await this._deliver()
      if (this._ticks % RECOVERY_EVERY_TICKS === 0) await this._recover()
    } catch (err) {
      this._deps.logger.error({ err }, 'Delivery tick failed')
    }
  }

  private _scheduleNext(): void {
    this._timer = setTimeout(() => {
      void this.tick().finally(() => {
        if (!this._stopped) this._scheduleNext()
      })
    }, DELIVERY_INTERVAL_MS)
  }

  private async _deliver(): Promise<void> {
    const results = await Promise.allSettled(this._deps.rails.map((rail) => rail.deliverDue()))

    for (const result of results) {
      if (result.status === SETTLED_REJECTED)
        this._deps.logger.error({ err: result.reason }, 'Delivering rail events failed')
    }
  }

  private async _recover(): Promise<void> {
    try {
      await this._deps.recovery.recoverStuckPayments()
    } catch (err) {
      this._deps.logger.error({ err }, 'Payment recovery failed')
    }
  }

  private _timer: NodeJS.Timeout | undefined
  private _running: Promise<void> | undefined
  private _stopped = false
  private _ticks = 0
}
