import { PROPOSAL_CHANGED_ERROR_CODE } from '../../contract/api/caseActionApi'

/** A failed `/api` call: the HTTP status and the error code from the response body. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/** Code used when the response is not a well-formed error body. */
export const UNKNOWN_ERROR_CODE = 'unknown_error'

/**
 * Whether a decision was refused because the proposal on screen changed meanwhile (superseded or decided), so the
 * page should show the current one.
 * @param error - anything thrown by the client
 */
export function isProposalChanged(error: unknown): boolean {
  return error instanceof ApiError && error.code === PROPOSAL_CHANGED_ERROR_CODE
}

/**
 * Text to show a user for a failed call.
 * @param error - anything thrown by the client
 * @returns the API's message, or a generic one
 */
export function describeError(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The request failed. Please try again.'
}
