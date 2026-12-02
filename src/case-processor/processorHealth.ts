import http from 'node:http'

import { HttpStatus } from '../../contract/api/httpStatus'

import type { Logger } from '../logger/logger'
import type { Clock } from '../clock/clock'
import type { CaseWork } from './caseProcessor'

/**
 * How long the loop may go without starting a poll before it counts as stuck. Above the longest normal gap: one
 * case with a model call (`AGENT_TIMEOUT_MS`, 60 s) plus routing and the poll wait.
 */
export const STALL_AFTER_MS = 120_000

const HEALTH_PATH = '/health'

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

/**
 * Serves `GET /health` for a liveness probe: 200 while the loop polls, 503 once it is stalled. Only started when
 * `PROCESSOR_HEALTH_PORT` is set (Kubernetes); Heroku has no use for it.
 */
export function startHealthServer(port: number, heartbeat: Heartbeat, logger: Logger): http.Server {
  const server = http.createServer((req, res) => {
    if (req.url !== HEALTH_PATH) {
      res.writeHead(HttpStatus.NotFound).end()
      return
    }

    const stalled = heartbeat.isStalled()
    if (stalled) logger.warn('Case processor loop stalled')
    res
      .writeHead(stalled ? HttpStatus.ServiceUnavailable : HttpStatus.Ok, { 'content-type': 'application/json' })
      .end(JSON.stringify({ stalled }))
  })

  server.listen(port, () => logger.info({ port }, 'Case processor health endpoint listening'))
  return server
}
