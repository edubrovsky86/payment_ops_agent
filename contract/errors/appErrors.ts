import { HttpStatus } from '../api/httpStatus'

/** Base class for every domain error. Carries what the API boundary needs to build a response. */
export class AppError extends Error {
  constructor(message: string, http: { readonly status: number; readonly code: string }, options?: ErrorOptions) {
    super(message, options)
    this.name = new.target.name
    this.status = http.status
    this.code = http.code
  }

  public readonly status: number
  public readonly code: string
}

/** The request is malformed or breaks a business rule. */
export class ValidationError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: HttpStatus.BadRequest, code: 'validation_error' }, options)
  }
}

/** No valid session. */
export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', options?: ErrorOptions) {
    super(message, { status: HttpStatus.Unauthorized, code: 'unauthorized' }, options)
  }
}

/** The session's role may not do this. */
export class ForbiddenError extends AppError {
  constructor(message = 'Not allowed for this role', options?: ErrorOptions) {
    super(message, { status: HttpStatus.Forbidden, code: 'forbidden' }, options)
  }
}

/** The requested thing does not exist. */
export class NotFoundError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: HttpStatus.NotFound, code: 'not_found' }, options)
  }
}

/** The request conflicts with current state (for example a case that already moved on). */
export class ConflictError extends AppError {
  constructor(message: string, options?: ErrorOptions, code = 'conflict') {
    super(message, { status: HttpStatus.Conflict, code }, options)
  }
}

/** A case processor acted on a case whose lease it no longer holds: another processor or a person took it over. */
export class LeaseLostError extends ConflictError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options, 'lease_lost')
  }
}

/** A dependency the request needs (the database) cannot be reached right now; retrying later may succeed. */
export class ServiceUnavailableError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: HttpStatus.ServiceUnavailable, code: 'service_unavailable' }, options)
  }
}

/** A code path that the type system says cannot be reached was reached: a bug, never a user error. */
export class UnreachableError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: HttpStatus.InternalServerError, code: 'unreachable' }, options)
  }
}

function bigintToString(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value
}

/** Marks a branch the compiler proves unreachable, so a new union member fails to compile where it is unhandled. */
export function assertNever(value: never): never {
  throw new UnreachableError(`Unhandled value: ${JSON.stringify(value, bigintToString)}`)
}
