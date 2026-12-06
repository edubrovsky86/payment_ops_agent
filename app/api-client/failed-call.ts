import { PROPOSAL_CHANGED_ERROR_CODE } from '../../contract/api/case-action-api.types'
import { ApiError } from './api.errors'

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
