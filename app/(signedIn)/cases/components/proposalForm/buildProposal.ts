import { assertNever } from '../../../../../contract/errors/assertNever'
import { FixAction } from '../../../../../contract/cases/case.enums'
import { RailName } from '../../../../../contract/rails/railTypes'
import { proposalSchema, type Proposal } from '../../../../../contract/gateway/proposal.types'

import type { ReviewerAction } from '../../../../../contract/gateway/routeActions'
import type { ProposalFormValues } from './proposalFormValues/proposalFormValues'

/** Tags of `ProposalFormResult`. */
export const ProposalFormResultType = {
  ValidProposal: 'validProposal',
  InvalidProposal: 'invalidProposal',
} as const

/** The form's result: a proposal the API's own schema accepts, or what is wrong. */
export type ProposalFormResult =
  | { readonly type: typeof ProposalFormResultType.ValidProposal; readonly proposal: Proposal }
  | { readonly type: typeof ProposalFormResultType.InvalidProposal; readonly message: string }

function nonEmpty(fields: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {}

  for (const [key, value] of Object.entries(fields)) {
    if (value.trim() !== '') result[key] = value.trim()
  }

  return result
}

function paramsOf(action: ReviewerAction, values: ProposalFormValues, rail: RailName): Record<string, string> {
  switch (action) {
    case FixAction.ReturnToSender:
      return {}
    case FixAction.RequestInfo:
      return { message: values.message.trim() }
    case FixAction.ResendCorrected:
      return nonEmpty({
        creditorName: values.creditorName,
        creditorAccount: values.creditorAccount,
        // A SEPA payment has no network, and the form hides the field: a value carried over from an earlier
        // proposal must not be sent unseen.
        network: rail === RailName.Stablecoin ? values.network : '',
      })
    default:
      return assertNever(action)
  }
}

function describeProblem(values: ProposalFormValues, rail: RailName): string {
  if (values.reasoning.trim() === '') return 'Say why this fix is right.'
  if (values.action === FixAction.RequestInfo) return 'Write the message to the customer.'

  return rail === RailName.Stablecoin
    ? 'Correct at least one detail: the name, the account or the network.'
    : 'Correct at least one detail: the name or the account.'
}

/**
 * Builds the proposal to send from the form and checks it with the shared schema.
 * @param values - the form values
 * @param rail - the payment's rail: a network is only sent for the stablecoin rail, where the form shows it
 * @returns the proposal, or the first problem in words
 */
export function buildProposal(values: ProposalFormValues, rail: RailName): ProposalFormResult {
  const { action, confidence } = values

  if (action === null) return { type: ProposalFormResultType.InvalidProposal, message: 'Choose a fix.' }
  if (confidence === null) return { type: ProposalFormResultType.InvalidProposal, message: 'Say how sure you are.' }
  const parsed = proposalSchema.safeParse({
    action,
    params: paramsOf(action, values, rail),
    confidence,
    reasoning: values.reasoning.trim(),
    evidenceRefs: [],
  })

  if (parsed.success) return { type: ProposalFormResultType.ValidProposal, proposal: parsed.data }

  return { type: ProposalFormResultType.InvalidProposal, message: describeProblem(values, rail) }
}
