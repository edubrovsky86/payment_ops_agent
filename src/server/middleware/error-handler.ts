import { AppError } from '../../errors'

import type { ErrorRequestHandler } from 'express'

const INTERNAL_ERROR_STATUS = 500

/** Maps errors to HTTP responses and logs each one once, with the request id. */
// Express recognizes an error handler by its four parameters.
// eslint-disable-next-line max-params
export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, _next) => {
  if (err instanceof AppError) {
    req.log.warn({ err }, 'Request failed')
    res.status(err.status).json({ error: { code: err.code, message: err.message }, requestId: req.id })
    return
  }
  req.log.error({ err }, 'Unhandled error')
  res
    .status(INTERNAL_ERROR_STATUS)
    .json({ error: { code: 'internal_error', message: 'Internal error' }, requestId: req.id })
}
