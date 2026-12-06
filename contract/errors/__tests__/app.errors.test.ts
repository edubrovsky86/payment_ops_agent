import { describe, expect, it } from 'vitest'

import {
  AppError,
  ConflictError,
  ForbiddenError,
  LeaseLostError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../app.errors'

describe('errors', () => {
  describe('status and code', () => {
    it.each([
      [new ValidationError('bad'), 400, 'validation_error'],
      [new UnauthorizedError(), 401, 'unauthorized'],
      [new ForbiddenError(), 403, 'forbidden'],
      [new NotFoundError('missing'), 404, 'not_found'],
      [new ConflictError('moved on'), 409, 'conflict'],
      [new LeaseLostError('taken over'), 409, 'lease_lost'],
    ])('%s maps to %i %s', (error, status, code) => {
      expect(error).toBeInstanceOf(AppError)
      expect({ status: error.status, code: error.code }).toStrictEqual({ status, code })
    })
  })

  it('keeps the original cause and uses the class name', () => {
    const cause = new Error('db down')
    const error = new NotFoundError('missing', { cause })

    expect(error.cause).toBe(cause)
    expect(error.name).toBe('NotFoundError')
  })
})
