import { describe, expect, it, vi } from 'vitest'

import { createLogger } from '../../logger/logger'
import { installShutdown, SHUTDOWN_TIMEOUT_MS } from '../case-processor-shutdown'

import type { ShutdownProcess } from '../case-processor-shutdown'

const logger = createLogger('silent')

function setup(
  loopDone: () => Promise<void> = () => Promise.resolve(),
  releaseInFlight: () => Promise<void> = () => Promise.resolve(),
): {
  emit: (event: string, arg?: unknown) => void
  exits: number[]
  events: string[]
  stop: AbortController
} {
  const listeners = new Map<string, (...args: unknown[]) => void>()
  const exits: number[] = []
  const events: string[] = []
  const stop = new AbortController()

  const proc: ShutdownProcess = {
    on: (event, listener) => listeners.set(event, listener),
    exit: (code) => {
      exits.push(code)
      return undefined as never
    },
  }

  installShutdown(
    {
      stop,
      loopDone: async () => {
        events.push('loopDone')
        await loopDone()
      },
      releaseInFlight: async () => {
        events.push('releaseInFlight')
        await releaseInFlight()
      },
      closeDatabase: () => {
        events.push('closeDatabase')
        return Promise.resolve()
      },
    },
    proc,
    logger,
  )

  return { emit: (event, arg) => listeners.get(event)?.(arg), exits, events, stop }
}

describe('installShutdown', () => {
  describe('on SIGTERM', () => {
    it('stops claiming, waits for the case, closes the database and exits 0, once', async () => {
      const s = setup()

      s.emit('SIGTERM')
      s.emit('SIGINT')
      await vi.waitFor(() => expect(s.exits).toStrictEqual([0]))

      expect(s.stop.signal.aborted).toBe(true)
      expect(s.events).toStrictEqual(['loopDone', 'closeDatabase'])
    })
  })

  describe('when the in-flight case does not finish', () => {
    it('exits 1 after the shutdown timeout', async () => {
      vi.useFakeTimers()
      try {
        const s = setup(() => new Promise<void>(() => undefined))

        s.emit('SIGINT')
        await vi.advanceTimersByTimeAsync(SHUTDOWN_TIMEOUT_MS)
        expect(s.exits).toStrictEqual([1])
        expect(s.events).toStrictEqual(['loopDone', 'releaseInFlight'])
      } finally {
        vi.useRealTimers()
      }
    })
  })

  describe('when closing fails', () => {
    it('exits 1', async () => {
      const s = setup(() => Promise.reject(new Error('stuck')))

      s.emit('SIGTERM')
      await vi.waitFor(() => expect(s.exits).toStrictEqual([1]))
    })
  })

  describe('on an unhandled error', () => {
    it.each(['unhandledRejection', 'uncaughtException'])('logs once and exits 1 on %s', (event) => {
      const s = setup()

      s.emit(event, new Error('bad'))
      expect(s.exits).toStrictEqual([1])
      expect(s.events).toStrictEqual([])
    })
  })
})
