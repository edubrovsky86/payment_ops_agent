import { AppError } from './appError'

/** A code path that the type system says cannot be reached was reached: a bug, never a user error. */
export class UnreachableError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: 500, code: 'unreachable' }, options)
  }
}
