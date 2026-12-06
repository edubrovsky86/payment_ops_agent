import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DELIVERY_INTERVAL_MS, DeliveryTicker, RECOVERY_EVERY_TICKS } from '../delivery-ticker'
import { createLogger } from '../../logger/logger'

import type { PaymentRecoveryService, PaymentRecoveryResult } from '../../payments/recovery/payment-recovery.service'

const NOTHING_RECOVERED: PaymentRecoveryResult = {
  skipped: false,
  resubmitted: 0,
  eventsReplayed: 0,
  casesConfirmed: 0,
}

function build(
  overrides: { deliverDue?: () => Promise<void>; recover?: PaymentRecoveryService['recoverStuckPayments'] } = {},
) {
  const deliverSepa = vi.fn(overrides.deliverDue ?? (() => Promise.resolve()))
  const deliverStable = vi.fn(() => Promise.resolve())
  const recover = vi.fn(overrides.recover ?? (() => Promise.resolve(NOTHING_RECOVERED)))
  const recovery: Pick<PaymentRecoveryService, 'recoverStuckPayments'> = { recoverStuckPayments: recover }
  const logger = createLogger('silent')
  const error = vi.spyOn(logger, 'error')

  const ticker = new DeliveryTicker({
    rails: [{ deliverDue: deliverSepa }, { deliverDue: deliverStable }],
    recovery: recovery as PaymentRecoveryService,
    logger,
  })

  return { ticker, deliverSepa, deliverStable, recover, error }
}

describe('DeliveryTicker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('tick', () => {
    it('delivers on every rail each tick and runs recovery on every Nth tick', async () => {
      const { ticker, deliverSepa, deliverStable, recover } = build()

      for (let tick = 0; tick < RECOVERY_EVERY_TICKS; tick++) await ticker.tick()

      expect({
        sepa: deliverSepa.mock.calls.length,
        stable: deliverStable.mock.calls.length,
        recovery: recover.mock.calls.length,
      }).toStrictEqual({ sepa: RECOVERY_EVERY_TICKS, stable: RECOVERY_EVERY_TICKS, recovery: 1 })
    })

    it('logs a failing rail and still delivers on the others and runs recovery', async () => {
      const { ticker, deliverStable, recover, error } = build({
        deliverDue: () => Promise.reject(new Error('listener failed')),
        recover: () => Promise.reject(new Error('db down')),
      })

      for (let tick = 0; tick < RECOVERY_EVERY_TICKS; tick++) await ticker.tick()

      expect({
        stable: deliverStable.mock.calls.length,
        recovery: recover.mock.calls.length,
        errors: error.mock.calls.length,
      }).toStrictEqual({ stable: RECOVERY_EVERY_TICKS, recovery: 1, errors: RECOVERY_EVERY_TICKS + 1 })
    })
  })

  describe('tick when something goes wrong', () => {
    it('logs a delivery that throws synchronously instead of rejecting', async () => {
      const { ticker, error } = build({
        deliverDue: () => {
          throw new Error('sync failure')
        },
      })

      await expect(ticker.tick()).resolves.toBeUndefined()
      expect(error).toHaveBeenCalled()
    })

    it('joins a tick in progress instead of starting another', async () => {
      let finish: () => void = () => undefined
      const { ticker, deliverSepa } = build({ deliverDue: () => new Promise<void>((resolve) => (finish = resolve)) })

      const first = ticker.tick()
      const second = ticker.tick()

      finish()
      await Promise.all([first, second])

      expect(deliverSepa).toHaveBeenCalledTimes(1)
    })
  })

  describe('start and stop', () => {
    it('ticks every second until stopped', async () => {
      const { ticker, deliverSepa } = build()

      ticker.start()
      await vi.advanceTimersByTimeAsync(DELIVERY_INTERVAL_MS * 3)
      await ticker.stop()
      await vi.advanceTimersByTimeAsync(DELIVERY_INTERVAL_MS * 3)

      expect(deliverSepa).toHaveBeenCalledTimes(3)
    })

    it('waits for the tick in progress', async () => {
      let finish: () => void = () => undefined
      const { ticker } = build({ deliverDue: () => new Promise<void>((resolve) => (finish = resolve)) })

      ticker.start()
      await vi.advanceTimersByTimeAsync(DELIVERY_INTERVAL_MS)

      let stopped = false
      const stopping = ticker.stop().then(() => (stopped = true))

      await vi.advanceTimersByTimeAsync(0)
      const waitedBefore = !stopped

      finish()
      await stopping

      expect({ waitedBefore, stopped }).toStrictEqual({ waitedBefore: true, stopped: true })
    })
  })
})
