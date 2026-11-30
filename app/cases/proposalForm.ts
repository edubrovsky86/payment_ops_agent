import { z } from 'zod'

import { CaseRoute, Confidence, FixAction, proposalSchema, type Proposal, type ProposalView } from '../../src/types'

/** The fixes a reviewer can propose. `escalate` is only proposed by the agent. */
export const editableActionSchema = z.enum([FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo])
export type EditableAction = z.infer<typeof editableActionSchema>

/** Schema of the confidence select. */
export const confidenceSchema = z.enum(Confidence)

/** What the proposal form holds. Every field is text, as typed. */
export interface ProposalFormValues {
  readonly action: EditableAction
  readonly confidence: Confidence
  readonly reasoning: string
  readonly creditorName: string
  readonly creditorAccount: string
  readonly network: string
  readonly message: string
}

/** The form's result: a proposal the API's own schema accepts, or what is wrong. */
export type ProposalFormResult =
  | { readonly type: 'validProposal'; readonly proposal: Proposal }
  | { readonly type: 'invalidProposal'; readonly message: string }

const ACTIONS_FOR_ANY_ROUTE: readonly EditableAction[] = [FixAction.ReturnToSender, FixAction.RequestInfo]

/**
 * The actions a reviewer may pick. A compliance case allows only return to sender and request information
 * (docs/domain.md); the server enforces it too.
 * @param route - the route of the case
 * @returns the actions, in display order
 */
export function editableActions(route: CaseRoute): readonly EditableAction[] {
  return route === CaseRoute.Compliance ? ACTIONS_FOR_ANY_ROUTE : [FixAction.ResendCorrected, ...ACTIONS_FOR_ANY_ROUTE]
}

/**
 * Starting values of the form: the open proposal's, or an empty return to sender when there is none.
 * @param view - the case's open proposal, if any
 * @param route - the route of the case
 * @returns the form values
 */
export function initialFormValues(view: ProposalView | null, route: CaseRoute): ProposalFormValues {
  const empty: ProposalFormValues = {
    action: editableActions(route)[0] ?? FixAction.ReturnToSender,
    confidence: Confidence.High,
    reasoning: '',
    creditorName: '',
    creditorAccount: '',
    network: '',
    message: '',
  }
  const proposal = view?.proposal
  if (proposal === undefined || proposal.action === FixAction.Escalate) return empty
  const base = { ...empty, action: proposal.action, confidence: proposal.confidence, reasoning: proposal.reasoning }
  switch (proposal.action) {
    case FixAction.ReturnToSender:
      return base
    case FixAction.ResendCorrected:
      return {
        ...base,
        creditorName: proposal.params.creditorName ?? '',
        creditorAccount: proposal.params.creditorAccount ?? '',
        network: proposal.params.network ?? '',
      }
    case FixAction.RequestInfo:
      return { ...base, message: proposal.params.message }
    default:
      return assertNever(proposal)
  }
}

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

function assertNever(value: never): never {
  throw new Error(`Unhandled value: ${JSON.stringify(value)}`)
}
