import { randomUUID } from 'node:crypto'

import { childLogger } from '../../logger/logger'

import type { RequestHandler } from 'express'
import type { Logger } from '../../logger/logger'

const REQUEST_ID_HEADER = 'x-request-id'
const VALID_REQUEST_ID = /^[\w-]{1,128}$/

declare module 'express-serve-static-core' {
  interface Request {
    id: string
    log: Logger
  }
}

/** Gives every request an id and a child logger, and logs one line per response. */
export function requestContext(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const incoming = req.header(REQUEST_ID_HEADER)

    req.id = incoming !== undefined && VALID_REQUEST_ID.test(incoming) ? incoming : randomUUID()
    req.log = childLogger(logger, { requestId: req.id })
    res.setHeader(REQUEST_ID_HEADER, req.id)
    const startedAt = Date.now()

    res.on('close', () => {
      req.log.info(
        { method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - startedAt },
        'Request',
      )
    })

    next()
  }
}
