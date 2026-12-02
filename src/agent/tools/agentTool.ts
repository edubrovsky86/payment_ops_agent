import { z } from 'zod'

import { UnknownTokenError } from '../../pseudonym/tokenMap'
import { ValidationError } from '../../../contract/errors/appErrors'

import type { TokenKind } from '../../pseudonym/tokenFormat'
import type { TokenMap } from '../../pseudonym/tokenMap'
import type { EvidenceBundle } from '../../../contract/cases/evidenceBundle'

/** A read-only tool the model may call. Every tool takes tokens, never raw identifiers. */
export interface AgentTool {
  readonly name: string
  readonly description: string
  /** JSON Schema of the input, sent to the model. */
  readonly inputJsonSchema: Readonly<Record<string, unknown>>
  /**
   * Validates the input and runs the tool.
   * @param input - what the model sent, unvalidated
   * @returns a JSON-serializable result without personal data
   * @throws ToolInputError when the input does not match the schema or names something the case does not hold
   */
  run(input: unknown): Promise<unknown>
}

/** What `defineTool` needs: the tool's name, description, Zod input schema and the function that does the work. */
export interface ToolSpec<S extends z.ZodType> {
  readonly name: string
  readonly description: string
  readonly inputSchema: S
  readonly run: (input: z.output<S>) => unknown
}

/** The model called a tool with input that does not match the tool's schema, or that it may not use. */
export class ToolInputError extends ValidationError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ToolInputError'
  }
}

/**
 * Builds a tool whose input is validated by its Zod schema before the work runs.
 * @param spec - the tool definition
 * @returns the tool
 */
export function defineTool<S extends z.ZodType>(spec: ToolSpec<S>): AgentTool {
  return {
    name: spec.name,
    description: spec.description,
    inputJsonSchema: z.toJSONSchema(spec.inputSchema),
    run: async (input): Promise<unknown> => {
      const parsed = spec.inputSchema.safeParse(input)

      if (!parsed.success) {
        throw new ToolInputError(`Invalid input: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`)
      }

      const result: unknown = await spec.run(parsed.data)

      return result
    },
  }
}

/**
 * The case a tool works on. Tools resolve the tokens the model sends against `tokens` and read the real bundle,
 * but build every result from `tokenized`, so a result never holds a real name or account.
 */
export interface CaseToolContext {
  readonly real: EvidenceBundle
  readonly tokenized: EvidenceBundle
  readonly tokens: TokenMap
}

/**
 * Resolves a token a tool accepts. A token of another kind is refused like an unknown one, so a tool can never be
 * used to measure a value it is not meant to look at (for example the length of a name).
 * @param context - the case whose tokens are resolved
 * @param token - what the model sent
 * @param kinds - the kinds the tool accepts
 * @returns the real value
 * @throws UnknownTokenError when the token is unknown or not of an accepted kind
 */
export function resolveToken(context: CaseToolContext, token: string, kinds: readonly TokenKind[]): string {
  if (!kinds.includes(context.tokens.kindOf(token))) throw new UnknownTokenError(token)
  return context.tokens.resolve(token)
}
