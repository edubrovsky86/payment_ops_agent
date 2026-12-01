'use client'

import { startTransition, useState, type FormEvent } from 'react'

import { Confidence } from '../../../../contract/gateway/proposal'
import { CaseRoute, FixAction } from '../../../../contract/cases/caseEnums'
import { type CaseId } from '../../../../contract/ids/entityIds'
import { type ProposalView } from '../../../../contract/api'
import { CONFIDENCE_LABEL, FIX_ACTION_LABEL } from '../../../components/caseLabels'
import { AlertRegion } from '../../../components/ui/AlertRegion'
import { StatusRegion } from '../../../components/ui/StatusRegion'
import { Button } from '../../../components/ui/Button'
import { cn } from '../../../components/ui/classNames'
import { Field } from '../../../components/ui/Field'
import { Select, TextArea, TextInput } from '../../../components/ui/FormControls'
import { Heading } from '../../../components/ui/Heading'
import { SURFACE_CLASS } from '../../../components/ui/Panel'
import { buildProposal, ProposalFormResultType } from '../buildProposal'
import { confidenceSchema, editableActionSchema } from '../proposalFormSchemas'
import { editableActions, initialFormValues, type ProposalFormValues } from '../proposalFormValues'
import { useProposalEdit } from '../useProposalEdit'
import { CaseChangeStateType } from '../caseChangeState'

/** Visible lines of the reasoning field. */
const REASONING_ROWS = 3
/** Visible lines of the message to the customer. */
const MESSAGE_ROWS = 2
/** Every confidence level, as select choices. */
const CONFIDENCE_OPTIONS = Object.values(Confidence).map((level) => ({ value: level, label: CONFIDENCE_LABEL[level] }))
/** Why a compliance case offers only request information. */
const COMPLIANCE_HOLD_HINT =
  'The funds stay held in suspense: on a compliance case no fix moves money. Freezing and reporting happen outside this tool.'

/** Props of `ProposalEditor`. `current` is the open proposal to edit, or `null` to propose a fix for an escalated case. */
interface ProposalEditorProps {
  readonly caseId: CaseId
  readonly route: CaseRoute
  readonly current: ProposalView | null
}

/** Edit the proposal, or pick a fix for an escalated case. Saving creates a new human proposal, so approvals start again. */
export function ProposalEditor({ caseId, route, current }: ProposalEditorProps) {
  const [values, setValues] = useState<ProposalFormValues>(() => initialFormValues(current, route))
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
    startTransition(() => submit(result.proposal))
  }

  return (
    <form
      aria-label={current ? 'Edit proposal' : 'Propose a fix'}
      onSubmit={onSubmit}
      className={cn(SURFACE_CLASS, 'flex flex-col gap-3')}
    >
      <Heading level="section" className="text-lg font-bold">
        {current ? 'Edit proposal' : 'Propose a fix'}
      </Heading>
      {route === CaseRoute.Compliance && <p className="text-muted">{COMPLIANCE_HOLD_HINT}</p>}
      <Field label="Action">
        <Select
          value={values.action}
          disabled={busy}
          onValueChange={changeAction}
          options={editableActions(route).map((action) => ({ value: action, label: FIX_ACTION_LABEL[action] }))}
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
