'use client'

import { useState, type FormEvent } from 'react'

import { Confidence } from '../../../contract/gateway/confidence'
import { FixAction } from '../../../contract/cases/fixAction'
import { type CaseId } from '../../../contract/ids/entityIds'
import { type CaseRoute } from '../../../contract/cases/caseRoute'
import { type ProposalView } from '../../../contract/api'
import { CONFIDENCE_LABEL, FIX_ACTION_LABEL } from '../../components/caseLabels'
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
    <form className={styles.editor} aria-label={current ? 'Edit proposal' : 'Propose a fix'} onSubmit={onSubmit}>
      <h2 className={styles.title}>{current ? 'Edit proposal' : 'Propose a fix'}</h2>
      <label className={styles.field}>
        Action
        <select value={values.action} disabled={busy} onChange={(event) => changeAction(event.target.value)}>
          {editableActions(route).map((action) => (
            <option key={action} value={action}>
              {FIX_ACTION_LABEL[action]}
            </option>
          ))}
        </select>
      </label>
      <ProposalParams values={values} disabled={busy} onChange={change} />
      <label className={styles.field}>
        Confidence
        <select value={values.confidence} disabled={busy} onChange={(event) => changeConfidence(event.target.value)}>
          {Object.values(Confidence).map((level) => (
            <option key={level} value={level}>
              {CONFIDENCE_LABEL[level]}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        Reasoning
        <textarea
          value={values.reasoning}
          rows={REASONING_ROWS}
          disabled={busy}
          onChange={(event) => change({ reasoning: event.target.value })}
        />
      </label>
      <button type="submit" className={styles.save} disabled={busy}>
        Save proposal
      </button>
      {problem ? <p role="alert">{problem}</p> : null}
      {state.type === ReviewDecisionStateType.Decided ? (
        <p role="status">Proposal saved. Approvals start again.</p>
      ) : null}
      {state.type === ReviewDecisionStateType.Failed ? <p role="alert">{state.message}</p> : null}
    </form>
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
      <label className={styles.field}>
        Message to the customer
        <textarea
          value={values.message}
          rows={MESSAGE_ROWS}
          disabled={disabled}
          onChange={(event) => onChange({ message: event.target.value })}
        />
      </label>
    )
  }

  if (values.action === FixAction.ResendCorrected) {
    return (
      <>
        <label className={styles.field}>
          Corrected beneficiary name
          <input
            type="text"
            value={values.creditorName}
            disabled={disabled}
            onChange={(event) => onChange({ creditorName: event.target.value })}
          />
        </label>
        <label className={styles.field}>
          Corrected IBAN or wallet address
          <input
            type="text"
            value={values.creditorAccount}
            disabled={disabled}
            onChange={(event) => onChange({ creditorAccount: event.target.value })}
          />
        </label>
        <label className={styles.field}>
          Network (stablecoin)
          <input
            type="text"
            value={values.network}
            disabled={disabled}
            onChange={(event) => onChange({ network: event.target.value })}
          />
        </label>
      </>
    )
  }

  return null
}
