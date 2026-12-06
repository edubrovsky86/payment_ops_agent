'use client'

import { startTransition, useState, type FormEvent } from 'react'

import { Confidence } from '../../../../../contract/gateway/proposal'
import { RailName } from '../../../../../contract/rails/rail-types'
import { FixAction, type CaseRoute } from '../../../../../contract/cases/case-enums'
import { type CaseId } from '../../../../../contract/ids/entity-ids'
import { type ProposalView } from '../../../../../contract/api/case-detail-api'
import { CONFIDENCE_LABEL, FIX_ACTION_LABEL } from '../../../../components/labels/case-labels'
import { AlertRegion } from '../../../../components/ui/alert-region'
import { StatusRegion } from '../../../../components/ui/status-region'
import { Button } from '../../../../components/ui/button'
import { Field } from '../../../../components/ui/field'
import { Select, TextArea, TextInput } from '../../../../components/ui/form-controls'
import { buildProposal, ProposalFormResultType } from './build-proposal'
import { confidenceSchema, editableActionSchema } from './proposal-form-schemas'
import { complianceHint, editableActions, initialFormValues, type ProposalFormValues } from './proposal-form-values'
import { useProposalEdit } from './use-proposal-edit'
import { CaseChangeStateType } from '../case-change-state'

/**
 * Props of `ProposalEditor`. `current` is the open proposal to edit, or `null` to propose a fix for an escalated case.
 * `actions` are the case's reviewer actions from the case detail.
 */
interface ProposalEditorProps {
  readonly caseId: CaseId
  readonly route: CaseRoute
  readonly actions: readonly FixAction[]
  readonly current: ProposalView | null
  /** The payment's rail: a network only applies to the stablecoin rail. */
  readonly rail: RailName
  /** Runs once the proposal is saved, for a dialog to close. */
  readonly onSaved?: () => void
}

/** Props of `ProposalParams`. `onValueChange` gets the fields that changed. */
interface ProposalParamsProps {
  readonly values: ProposalFormValues
  readonly rail: RailName
  readonly disabled: boolean
  readonly onValueChange: (patch: Partial<ProposalFormValues>) => void
}

/** Visible lines of the reasoning field. */
const REASONING_ROWS = 3
/** Visible lines of the message to the customer. */
const MESSAGE_ROWS = 2
/** Every confidence level, as select choices. */
const CONFIDENCE_OPTIONS = Object.values(Confidence).map((level) => ({ value: level, label: CONFIDENCE_LABEL[level] }))

/** The fields of the chosen action's parameters. */
function ProposalParams({ values, rail, disabled, onValueChange }: ProposalParamsProps) {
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
        {rail === RailName.Stablecoin ? (
          <Field label="Network">
            <TextInput
              value={values.network}
              disabled={disabled}
              onValueChange={(network) => onValueChange({ network })}
            />
          </Field>
        ) : null}
      </>
    )
  }

  return null
}

/**
 * Edit the proposal, or pick a fix for an escalated case. Saving creates a new human proposal, so approvals start again.
 * It has no frame or heading of its own: the dialog or the panel it sits in names it.
 */
export function ProposalEditor({ caseId, route, actions, current, rail, onSaved }: ProposalEditorProps) {
  const [values, setValues] = useState<ProposalFormValues>(() => initialFormValues(current, actions))
  const hint = complianceHint(route, actions)
  const [problem, setProblem] = useState<string | null>(null)
  const { state, pending, submit } = useProposalEdit(caseId)
  const busy = pending || state.type === CaseChangeStateType.Decided
  // An edit replaces a proposal whose approvals start again; a new fix on an escalated case had none.
  const savedMessage = current ? 'Proposal saved. Approvals start again.' : 'Fix proposed. It now needs approval.'
  const change = (patch: Partial<ProposalFormValues>): void => setValues({ ...values, ...patch })

  const changeAction = (value: string): void => {
    const action = editableActionSchema.safeParse(value)

    change({ action: action.success ? action.data : null })
  }

  const changeConfidence = (value: string): void => {
    const confidence = confidenceSchema.safeParse(value)

    change({ confidence: confidence.success ? confidence.data : null })
  }

  // Not a form action: React resets a form after its action, and a controlled select keeps only its first value as
  // the one to reset to, so after a failed save the Action select would jump back while the state kept the new one.
  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const result = buildProposal(values, rail)

    if (result.type === ProposalFormResultType.InvalidProposal) return setProblem(result.message)
    setProblem(null)
    startTransition(() => submit(result.proposal, { message: savedMessage, ...(onSaved ? { onSaved } : {}) }))
  }

  return (
    <form aria-label={current ? 'Edit proposal' : 'Propose a fix'} onSubmit={onSubmit} className="flex flex-col gap-3">
      {hint && <p className="text-muted">{hint}</p>}
      <Field label="Action">
        <Select
          value={values.action ?? ''}
          disabled={busy}
          onValueChange={changeAction}
          options={[
            ...(values.action === null ? [{ value: '', label: 'Choose a fix' }] : []),
            ...editableActions(actions).map((action) => ({ value: action, label: FIX_ACTION_LABEL[action] })),
          ]}
        />
      </Field>
      <ProposalParams values={values} rail={rail} disabled={busy} onValueChange={change} />
      <Field label="Confidence">
        <Select
          value={values.confidence ?? ''}
          disabled={busy}
          onValueChange={changeConfidence}
          options={[
            ...(values.confidence === null ? [{ value: '', label: 'Choose how sure you are' }] : []),
            ...CONFIDENCE_OPTIONS,
          ]}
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
      <StatusRegion>{state.type === CaseChangeStateType.Decided ? savedMessage : ''}</StatusRegion>
      <AlertRegion>{problem ?? (state.type === CaseChangeStateType.Failed ? state.message : '')}</AlertRegion>
    </form>
  )
}
