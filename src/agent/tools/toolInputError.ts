import { ValidationError } from '../../errors'

/** The model called a tool with input that does not match the tool's schema, or that it may not use. */
export class ToolInputError extends ValidationError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ToolInputError'
  }
}
