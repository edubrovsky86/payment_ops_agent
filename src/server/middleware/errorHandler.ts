import { AppError, ValidationError } from '../../errors'

import type { ErrorRequestHandler } from 'express'

const INTERNAL_ERROR_STATUS = 500
const INTERNAL_ERROR_CODE = 'internal_error'

/** Body-parser and similar middleware throw errors that carry a 4xx `status` and `expose: true`. */
function isClientError(err: unknown): err is Error & { status: number } {
  return (
    err instanceof Error &&
    'status' in err &&
    typeof err.status === 'number' &&
    err.status >= 400 &&
    err.status < INTERNAL_ERROR_STATUS
  )
}

/** Maps errors to HTTP responses and logs each one once, with the request id. */
// Express recognizes an error handler by its four parameters.
// eslint-disable-next-line max-params
export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) {
    next(err)
    return
  }

  const known =
    !(err instanceof AppError) && isClientError(err) ? new ValidationError('Malformed request', { cause: err }) : err

  if (known instanceof AppError) {
    req.log.warn({ err: known }, 'Request failed')
    res.status(known.status).json({ error: { code: known.code, message: known.message }, requestId: req.id })

    return
  }

  req.log.error({ err }, 'Unhandled error')

  res
    .status(INTERNAL_ERROR_STATUS)
    .json({ error: { code: INTERNAL_ERROR_CODE, message: 'Internal error' }, requestId: req.id })
}
