import { ValidationError } from '../errors'

/** A token in text or a proposal that the token map of the case does not contain. */
export class UnknownTokenError extends ValidationError {
  constructor(token: string) {
    super(`Unknown token ${token}`)
    this.name = 'UnknownTokenError'
    this.token = token
  }

  public readonly token: string
}
