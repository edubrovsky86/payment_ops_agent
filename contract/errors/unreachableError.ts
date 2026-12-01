import { AppError } from './appError'
import { HttpStatus } from '../api/httpStatus'

/** A code path that the type system says cannot be reached was reached: a bug, never a user error. */
export class UnreachableError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, { status: HttpStatus.InternalServerError, code: 'unreachable' }, options)
  }
}

/** Marks a branch the compiler proves unreachable, so a new union member fails to compile where it is unhandled. */
export function assertNever(value: never): never {
  throw new UnreachableError(`Unhandled value: ${JSON.stringify(value, bigintToString)}`)
}

function bigintToString(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value
}
