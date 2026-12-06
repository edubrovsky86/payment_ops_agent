import { ValidationError } from '../../contract/errors/app.errors'

/** A token in text or a proposal that the token map of the case does not contain. */
export class UnknownTokenError extends ValidationError {
  constructor(token: string) {
    super(`Unknown token ${token}`)
    this.name = 'UnknownTokenError'
    this.token = token
  }

  public readonly token: string
}

/** A token that exists, but of a kind the parameter it was written in does not accept. */
export class TokenNotAllowedError extends ValidationError {
  constructor(token: string) {
    super(`Token ${token} is not allowed here`)
    this.name = 'TokenNotAllowedError'
    this.token = token
  }

  public readonly token: string
}
