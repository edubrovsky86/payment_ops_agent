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
    super(message, { status: 400, code: 'validation_error' }, options)
  }
}

/** No valid session. */
export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', options?: ErrorOptions) {
    super(message, { status: 401, code: 'unauthorized' }, options)
  }
}

/** The session's role may not do this. */
export class ForbiddenError extends AppError {
  constructor(message = 'Not allowed for this role', options?: ErrorOptions) {
    super(message, { status: 403, code: 'forbidden' }, options)
  }
}

/** The requested thing does not exist. */
export class NotFoundError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: 404, code: 'not_found' }, options)
  }
}

/** The request conflicts with current state (for example a case that already moved on). */
export class ConflictError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: 409, code: 'conflict' }, options)
  }
}

/** A code path that the type system says cannot be reached was reached: a bug, never a user error. */
export class UnreachableError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: 500, code: 'unreachable' }, options)
  }
}
