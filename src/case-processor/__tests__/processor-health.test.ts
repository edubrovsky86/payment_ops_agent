import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createLogger } from '../../logger/logger'
import { MockClock } from '../../testing/mocks/mock-clock'
import { Heartbeat, isStalled, STALL_AFTER_MS } from '../processor-health'
import { startHealthServer } from '../health-server'

import type http from 'node:http'

const logger = createLogger('silent')
const START = new Date('2026-01-01T00:00:00.000Z')
const ANY_FREE_PORT = 0

describe('isStalled', () => {
  it('is false up to the threshold and true after it', () => {
    const at = (ms: number): Date => new Date(START.getTime() + ms)

    expect([isStalled(START, at(STALL_AFTER_MS)), isStalled(START, at(STALL_AFTER_MS + 1))]).toStrictEqual([
      false,
      true,
    ])
  })
})

describe('Heartbeat', () => {
  it('is healthy at start, stalls without polls, and recovers on the next poll', async () => {
    const clock = new MockClock(START)
    const heartbeat = new Heartbeat(clock)
    const work = heartbeat.around({ processNext: vi.fn(() => Promise.resolve(false)) })

    const atStart = heartbeat.isStalled()
    clock.advance(STALL_AFTER_MS + 1)
    const withoutPolls = heartbeat.isStalled()
    await work.processNext()
    const afterPoll = heartbeat.isStalled()

    expect({ atStart, withoutPolls, afterPoll }).toStrictEqual({ atStart: false, withoutPolls: true, afterPoll: false })
  })

  it('counts a failing poll as a beat, so a database outage does not look like a stuck loop', async () => {
    const clock = new MockClock(START)
    const heartbeat = new Heartbeat(clock)
    const work = heartbeat.around({ processNext: vi.fn(() => Promise.reject(new Error('database down'))) })

    clock.advance(STALL_AFTER_MS + 1)
    await expect(work.processNext()).rejects.toThrow('database down')

    expect(heartbeat.isStalled()).toBe(false)
  })
})

describe('startHealthServer', () => {
  let server: http.Server | undefined

  afterEach(() => {
    server?.close()
  })

  it('answers 200 while polling, 503 once stalled, and 404 on other paths', async () => {
    const clock = new MockClock(START)
    server = startHealthServer(ANY_FREE_PORT, new Heartbeat(clock), logger)

    const healthy = await request(server).get('/health')
    clock.advance(STALL_AFTER_MS + 1)
    const stalled = await request(server).get('/health')
    const other = await request(server).get('/other')

    expect([healthy.status, healthy.body, stalled.status, stalled.body, other.status]).toStrictEqual([
      200,
      { stalled: false },
      503,
      { stalled: true },
      404,
    ])
  })
})
