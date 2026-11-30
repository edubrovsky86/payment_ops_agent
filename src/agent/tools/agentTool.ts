import { z } from 'zod'

import { ToolInputError } from './toolInputError'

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
