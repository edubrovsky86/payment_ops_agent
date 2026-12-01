import { AppError } from './appError'
import { HttpStatus } from '../api/httpStatus'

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
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: HttpStatus.Conflict, code: 'conflict' }, options)
  }
}
