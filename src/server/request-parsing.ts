import { UnauthorizedError, ValidationError } from '../../contract/errors/app.errors'
import { caseIdSchema } from '../../contract/ids/entity-ids.types'

import type { Request } from 'express'
import type { z } from 'zod'
import type { CaseId } from '../../contract/ids/entity-ids.types'
import type { Session } from '../../contract/auth/session.types'

function describeIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`).join('; ')
}

/**
 * Parses untrusted input (a body or a query) with its schema.
 * @param schema - the schema of the request part
 * @param data - what the client sent
 * @throws ValidationError when the input does not match, with the Zod error as cause
 */
export function parseInput<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const parsed = schema.safeParse(data)

  if (!parsed.success) throw new ValidationError(describeIssues(parsed.error), { cause: parsed.error })

  return parsed.data
}

/** The signed-in user. The API router requires a session, so a missing one is a bug in the route order. */
export function sessionOf(req: Request): Session {
  if (req.session === undefined) throw new UnauthorizedError()
  return req.session
}

/** The `:id` of a case route. */
export function caseIdOf(req: Request): CaseId {
  return parseInput(caseIdSchema, req.params['id'])
}
