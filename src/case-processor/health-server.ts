import http from 'node:http'
import { HttpStatus } from '../../contract/api/http-status.consts'
import type { Heartbeat } from './processor-health'

import type { Logger } from '../logger'

export const HEALTH_PATH = '/health'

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
