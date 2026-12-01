'use client'

import { startTransition, useState, type FormEvent } from 'react'

import { Confidence } from '../../../../contract/gateway/proposal'
import { FixAction, type CaseRoute } from '../../../../contract/cases/caseEnums'
import { type CaseId } from '../../../../contract/ids/entityIds'
import { type ProposalView } from '../../../../contract/api'
import { CONFIDENCE_LABEL, FIX_ACTION_LABEL } from '../../../components/caseLabels'
import { AlertRegion } from '../../../components/ui/AlertRegion'
import { StatusRegion } from '../../../components/ui/StatusRegion'
import { Button } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { Select, TextArea, TextInput } from '../../../components/ui/FormControls'
import { buildProposal, ProposalFormResultType } from '../buildProposal'
import { confidenceSchema, editableActionSchema } from '../proposalFormSchemas'
import { complianceHint, editableActions, initialFormValues, type ProposalFormValues } from '../proposalFormValues'
import { useProposalEdit } from '../useProposalEdit'
import { CaseChangeStateType } from '../caseChangeState'

/** Visible lines of the reasoning field. */
const REASONING_ROWS = 3
/** Visible lines of the message to the customer. */
const MESSAGE_ROWS = 2
/** Every confidence level, as select choices. */
const CONFIDENCE_OPTIONS = Object.values(Confidence).map((level) => ({ value: level, label: CONFIDENCE_LABEL[level] }))
/**
 * Props of `ProposalEditor`. `current` is the open proposal to edit, or `null` to propose a fix for an escalated case.
 * `actions` are the case's reviewer actions from the case detail.
 */
interface ProposalEditorProps {
  readonly caseId: CaseId
  readonly route: CaseRoute
  readonly actions: readonly FixAction[]
  readonly current: ProposalView | null
  /** Runs once the proposal is saved, for a dialog to close. */
  readonly onSaved?: () => void
}

/**
 * Edit the proposal, or pick a fix for an escalated case. Saving creates a new human proposal, so approvals start again.
 * It has no frame or heading of its own: the dialog or the panel it sits in names it.
 */
export function ProposalEditor({ caseId, route, actions, current, onSaved }: ProposalEditorProps) {
  const [values, setValues] = useState<ProposalFormValues>(() => initialFormValues(current, actions))
  const hint = complianceHint(route, actions)
  const [problem, setProblem] = useState<string | null>(null)
  const { state, pending, submit } = useProposalEdit(caseId)
  const busy = pending || state.type === CaseChangeStateType.Decided
  const change = (patch: Partial<ProposalFormValues>): void => setValues({ ...values, ...patch })

  const changeAction = (value: string): void => {
    const action = editableActionSchema.safeParse(value)

    if (action.success) change({ action: action.data })
  }

  const changeConfidence = (value: string): void => {
    const confidence = confidenceSchema.safeParse(value)

    if (confidence.success) change({ confidence: confidence.data })
  }

  // Not a form action: React resets a form after its action, and a controlled select keeps only its first value as
  // the one to reset to, so after a failed save the Action select would jump back while the state kept the new one.
  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const result = buildProposal(values)

    if (result.type === ProposalFormResultType.InvalidProposal) return setProblem(result.message)
    setProblem(null)
    // An edit replaces a proposal whose approvals start again; a new fix on an escalated case had none.
    const message = current ? 'Proposal saved. Approvals start again.' : 'Fix proposed. It now needs approval.'

    startTransition(() => submit(result.proposal, { message, ...(onSaved ? { onSaved } : {}) }))
  }

  return (
    <form aria-label={current ? 'Edit proposal' : 'Propose a fix'} onSubmit={onSubmit} className="flex flex-col gap-3">
      {hint && <p className="text-muted">{hint}</p>}
      <Field label="Action">
        <Select
          value={values.action}
          disabled={busy}
          onValueChange={changeAction}
          options={editableActions(actions).map((action) => ({ value: action, label: FIX_ACTION_LABEL[action] }))}
        />
      </Field>
      <ProposalParams values={values} disabled={busy} onValueChange={change} />
      <Field label="Confidence">
        <Select
          value={values.confidence}
          disabled={busy}
          onValueChange={changeConfidence}
          options={CONFIDENCE_OPTIONS}
        />
      </Field>
      <Field label="Reasoning">
        <TextArea
          value={values.reasoning}
          rows={REASONING_ROWS}
          disabled={busy}
          onValueChange={(reasoning) => change({ reasoning })}
        />
      </Field>
      <Button type="submit" variant="primary" className="self-end" disabled={busy}>
        Save proposal
      </Button>
      <StatusRegion>
        {state.type === CaseChangeStateType.Decided ? 'Proposal saved. Approvals start again.' : ''}
      </StatusRegion>
      <AlertRegion>{problem ?? (state.type === CaseChangeStateType.Failed ? state.message : '')}</AlertRegion>
    </form>
  )
}

/** Props of `ProposalParams`. `onValueChange` gets the fields that changed. */
interface ProposalParamsProps {
  readonly values: ProposalFormValues
  readonly disabled: boolean
  readonly onValueChange: (patch: Partial<ProposalFormValues>) => void
}

/** The fields of the chosen action's parameters. */
function ProposalParams({ values, disabled, onValueChange }: ProposalParamsProps) {
  if (values.action === FixAction.RequestInfo) {
    return (
      <Field label="Message to the customer">
        <TextArea
          value={values.message}
          rows={MESSAGE_ROWS}
          disabled={disabled}
          onValueChange={(message) => onValueChange({ message })}
        />
      </Field>
    )
  }

  if (values.action === FixAction.ResendCorrected) {
    return (
      <>
        <Field label="Corrected beneficiary name">
          <TextInput
            value={values.creditorName}
            disabled={disabled}
            onValueChange={(creditorName) => onValueChange({ creditorName })}
          />
        </Field>
        <Field label="Corrected IBAN or wallet address">
          <TextInput
            value={values.creditorAccount}
            disabled={disabled}
            onValueChange={(creditorAccount) => onValueChange({ creditorAccount })}
          />
        </Field>
        <Field label="Network (stablecoin)">
          <TextInput
            value={values.network}
            disabled={disabled}
            onValueChange={(network) => onValueChange({ network })}
          />
        </Field>
      </>
    )
  }

  return null
}
