import { ValidationError } from '../../../contract/errors/app.errors'

/** A tool call cut short because the run's signal aborted. Never leaves the toolbox: it becomes an error result. */
export class ToolAbortedError extends Error {}

/** The model called a tool with input that does not match the tool's schema, or that it may not use. */
export class ToolInputError extends ValidationError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ToolInputError'
  }
}
