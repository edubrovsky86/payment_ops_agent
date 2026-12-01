'use client'

import { useState, type FormEvent } from 'react'

import { Confidence } from '../../../../contract/gateway/proposal'
import { FixAction, type CaseRoute } from '../../../../contract/cases/caseEnums'
import { type CaseId } from '../../../../contract/ids/entityIds'
import { type ProposalView } from '../../../../contract/api'
import { CONFIDENCE_LABEL, FIX_ACTION_LABEL } from '../../../components/caseLabels'
import { Button } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { Form } from '../../../components/ui/Form'
import { Select, TextArea, TextInput } from '../../../components/ui/FormControls'
import { Heading } from '../../../components/ui/Heading'
import { Text } from '../../../components/ui/Text'
import { buildProposal, ProposalFormResultType } from '../buildProposal'
import { confidenceSchema, editableActionSchema } from '../proposalFormSchemas'
import { editableActions, initialFormValues, type ProposalFormValues } from '../proposalFormValues'
import { useProposalEdit } from '../useProposalEdit'
import styles from './ProposalEditor.module.css'
import { ReviewDecisionStateType } from '../reviewDecisionState'

/** Visible lines of the reasoning field. */
const REASONING_ROWS = 3
/** Visible lines of the message to the customer. */
const MESSAGE_ROWS = 2
/** Every confidence level, as select choices. */
const CONFIDENCE_OPTIONS = Object.values(Confidence).map((level) => ({ value: level, label: CONFIDENCE_LABEL[level] }))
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
  const { state, submit } = useProposalEdit(caseId)
  const busy = state.type === ReviewDecisionStateType.Submitting || state.type === ReviewDecisionStateType.Decided
  const change = (patch: Partial<ProposalFormValues>): void => setValues({ ...values, ...patch })

  const changeAction = (value: string): void => {
    const action = editableActionSchema.safeParse(value)

    if (action.success) change({ action: action.data })
  }

  const changeConfidence = (value: string): void => {
    const confidence = confidenceSchema.safeParse(value)

    if (confidence.success) change({ confidence: confidence.data })
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const result = buildProposal(values)

    if (result.type === ProposalFormResultType.InvalidProposal) return setProblem(result.message)
    setProblem(null)
    submit(result.proposal)
  }

  return (
    <Form className={styles.editor} label={current ? 'Edit proposal' : 'Propose a fix'} onSubmit={onSubmit}>
      <Heading level="section" className={styles.title}>
        {current ? 'Edit proposal' : 'Propose a fix'}
      </Heading>
      <Field label="Action">
        <Select
          value={values.action}
          disabled={busy}
          onValueChange={changeAction}
          options={editableActions(route).map((action) => ({ value: action, label: FIX_ACTION_LABEL[action] }))}
        />
      </Field>
      <ProposalParams values={values} disabled={busy} onChange={change} />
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
      <Button type="submit" variant="primary" className={styles.save} disabled={busy}>
        Save proposal
      </Button>
      {problem ? <Text role="alert">{problem}</Text> : null}
      {state.type === ReviewDecisionStateType.Decided ? (
        <Text role="status">Proposal saved. Approvals start again.</Text>
      ) : null}
      {state.type === ReviewDecisionStateType.Failed ? <Text role="alert">{state.message}</Text> : null}
    </Form>
  )
}

interface ProposalParamsProps {
  readonly values: ProposalFormValues
  readonly disabled: boolean
  readonly onChange: (patch: Partial<ProposalFormValues>) => void
}

function ProposalParams({ values, disabled, onChange }: ProposalParamsProps) {
  if (values.action === FixAction.RequestInfo) {
    return (
      <Field label="Message to the customer">
        <TextArea
          value={values.message}
          rows={MESSAGE_ROWS}
          disabled={disabled}
          onValueChange={(message) => onChange({ message })}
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
            onValueChange={(creditorName) => onChange({ creditorName })}
          />
        </Field>
        <Field label="Corrected IBAN or wallet address">
          <TextInput
            value={values.creditorAccount}
            disabled={disabled}
            onValueChange={(creditorAccount) => onChange({ creditorAccount })}
          />
        </Field>
        <Field label="Network (stablecoin)">
          <TextInput value={values.network} disabled={disabled} onValueChange={(network) => onChange({ network })} />
        </Field>
      </>
    )
  }

  return null
}
