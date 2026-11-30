import { assertNever } from '../../contract/errors/unreachableError'
import { FixAction } from '../../contract/cases/fixAction'
import { proposalSchema, type Proposal } from '../../contract/gateway/proposal'

import type { ProposalFormValues } from './proposalFormValues'

/** The form's result: a proposal the API's own schema accepts, or what is wrong. */
export type ProposalFormResult =
  | { readonly type: 'validProposal'; readonly proposal: Proposal }
  | { readonly type: 'invalidProposal'; readonly message: string }

/**
 * Builds the proposal to send from the form and checks it with the shared schema.
 * @param values - the form values
 * @returns the proposal, or the first problem in words
 */
export function buildProposal(values: ProposalFormValues): ProposalFormResult {
  const parsed = proposalSchema.safeParse({
    action: values.action,
    params: paramsOf(values),
    confidence: values.confidence,
    reasoning: values.reasoning.trim(),
    evidenceRefs: [],
  })

  if (parsed.success) return { type: 'validProposal', proposal: parsed.data }

  return { type: 'invalidProposal', message: describeProblem(values) }
}

function paramsOf(values: ProposalFormValues): Record<string, string> {
  switch (values.action) {
    case FixAction.ReturnToSender:
      return {}
    case FixAction.RequestInfo:
      return { message: values.message.trim() }
    case FixAction.ResendCorrected:
      return nonEmpty({
        creditorName: values.creditorName,
        creditorAccount: values.creditorAccount,
        network: values.network,
      })
    default:
      return assertNever(values.action)
  }
}

function nonEmpty(fields: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {}

  for (const [key, value] of Object.entries(fields)) {
    if (value.trim() !== '') result[key] = value.trim()
  }

  return result
}

function describeProblem(values: ProposalFormValues): string {
  if (values.reasoning.trim() === '') return 'Say why this fix is right.'
  if (values.action === FixAction.RequestInfo) return 'Write the message to the customer.'

  return 'Correct at least one detail: the name, the account or the network.'
}
