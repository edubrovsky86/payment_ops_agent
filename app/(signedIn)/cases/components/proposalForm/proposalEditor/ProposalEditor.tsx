'use client'

import { useRouter } from 'next/navigation'
import { startTransition, useState, type FormEvent } from 'react'

import { Confidence } from '../../../../../../contract/gateway/proposal.types'
import type { RailName } from '../../../../../../contract/rails/railTypes'
import type { CaseRoute, FixAction } from '../../../../../../contract/cases/case.enums'
import { type CaseId } from '../../../../../../contract/ids/entityIds.types'
import { type ProposalView } from '../../../../../../contract/api/caseDetailApi.types'
import { CONFIDENCE_LABEL, FIX_ACTION_LABEL } from '../../../../../components/labels/caseLabels'
import { AlertRegion } from '../../../../../components/ui/AlertRegion'
import { StatusRegion } from '../../../../../components/ui/StatusRegion'
import { Button } from '../../../../../components/ui/Button'
import { Field } from '../../../../../components/ui/Field'
import { Select } from '../../../../../components/ui/formControls/Select'
import { TextArea } from '../../../../../components/ui/formControls/TextArea'
import { buildProposal, ProposalFormResultType } from '../buildProposal'
import { reviewerActionSchema } from '../../../../../../contract/gateway/routeActions'
import { confidenceSchema } from '../proposalForm.types'
import { complianceHint } from '../proposalFormValues/complianceHint'
import { editableActions } from '../proposalFormValues/editableActions'
import { initialFormValues, type ProposalFormValues } from '../proposalFormValues/proposalFormValues'
import { ProposalParams } from './ProposalParams'
import { useProposalEdit } from '../useProposalEdit'
import { CaseChangeStateType } from '../../caseChangeState'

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
  /** Told when a save starts and ends, for a dialog to stay open while one is on its way. */
  readonly onSavingChange?: (saving: boolean) => void
}

/** Visible lines of the reasoning field. */
const REASONING_ROWS = 3
/** Every confidence level, as select choices. */
const CONFIDENCE_OPTIONS = Object.values(Confidence).map((level) => ({ value: level, label: CONFIDENCE_LABEL[level] }))

/** The form's name, its field labels, the empty choices and the button. */
const LABEL = {
  edit: 'Edit proposal',
  propose: 'Propose a fix',
  action: 'Action',
  confidence: 'Confidence',
  reasoning: 'Reasoning',
  save: 'Save proposal',
  saving: 'Saving the proposal…',
  showCurrent: 'Show the current proposal',
} as const

const CHOOSE_ACTION = { value: '', label: 'Choose a fix' } as const
const CHOOSE_CONFIDENCE = { value: '', label: 'Choose how sure you are' } as const

/** What the status says once saved. An edit replaces a proposal whose approvals start again; a new fix had none. */
const SAVED_MESSAGE = {
  edited: 'Proposal saved. Approvals start again.',
  proposed: 'Fix proposed. It now needs approval.',
} as const

/**
 * Edit the proposal, or pick a fix for an escalated case. Saving creates a new human proposal, so approvals start again.
 * It has no frame or heading of its own: the dialog or the panel it sits in names it.
 */
export function ProposalEditor({
  caseId,
  route,
  actions,
  current,
  rail,
  onSaved,
  onSavingChange,
}: ProposalEditorProps) {
  const [values, setValues] = useState<ProposalFormValues>(() => initialFormValues(current, actions))
  const hint = complianceHint(route, actions)
  const [problem, setProblem] = useState<string | null>(null)
  // The edit replaces the proposal its values started from, not whatever is open when it is saved.
  const [replacesProposalId] = useState(() => current?.id ?? null)
  const { state, pending, submit } = useProposalEdit(caseId, replacesProposalId)
  const busy = pending || state.type === CaseChangeStateType.Decided
  const savedMessage = current ? SAVED_MESSAGE.edited : SAVED_MESSAGE.proposed
  const formLabel = current ? LABEL.edit : LABEL.propose
  const actionValue = values.action ?? ''
  const confidenceValue = values.confidence ?? ''
  const actionOptions = [
    ...(values.action === null ? [CHOOSE_ACTION] : []),
    ...editableActions(actions).map((action) => ({ value: action, label: FIX_ACTION_LABEL[action] })),
  ]
  const confidenceOptions = [...(values.confidence === null ? [CHOOSE_CONFIDENCE] : []), ...CONFIDENCE_OPTIONS]
  const status = pending ? LABEL.saving : state.type === CaseChangeStateType.Decided ? savedMessage : ''
  const alert = problem ?? (state.type === CaseChangeStateType.Failed ? state.message : '')
  const proposalChanged = state.type === CaseChangeStateType.Failed && state.proposalChanged
  const router = useRouter()

  const change = (patch: Partial<ProposalFormValues>): void => {
    setValues({ ...values, ...patch })
  }

  const changeAction = (value: string): void => {
    const action = reviewerActionSchema.safeParse(value)

    change({ action: action.success ? action.data : null })
  }

  const changeConfidence = (value: string): void => {
    const confidence = confidenceSchema.safeParse(value)

    change({ confidence: confidence.success ? confidence.data : null })
  }

  const changeReasoning = (reasoning: string): void => {
    change({ reasoning })
  }

  // Not a form action: React resets a form after its action, and a controlled select keeps only its first value as
  // the one to reset to, so after a failed save the Action select would jump back while the state kept the new one.
  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const result = buildProposal(values, rail)

    if (result.type === ProposalFormResultType.InvalidProposal) return setProblem(result.message)
    setProblem(null)
    onSavingChange?.(true)
    startTransition(() =>
      submit(result.proposal, {
        message: savedMessage,
        ...(onSaved ? { onSaved } : {}),
        ...(onSavingChange ? { onSettled: () => onSavingChange(false) } : {}),
      }),
    )
  }

  // The edit started from a proposal that is gone: the refresh shows the current one (the dialog's editor starts
  // again from it), so the reviewer edits what is there now.
  const refresh = (): void => {
    router.refresh()
  }

  const hintNote = hint ? <p className="text-muted">{hint}</p> : null

  const showCurrent = proposalChanged ? (
    <Button type="button" className="self-start" onClick={refresh}>
      {LABEL.showCurrent}
    </Button>
  ) : null

  return (
    <form aria-label={formLabel} onSubmit={onSubmit} className="flex flex-col gap-3">
      {hintNote}
      <Field label={LABEL.action}>
        <Select value={actionValue} disabled={busy} onValueChange={changeAction} options={actionOptions} />
      </Field>
      <ProposalParams values={values} rail={rail} disabled={busy} onValueChange={change} />
      <Field label={LABEL.confidence}>
        <Select value={confidenceValue} disabled={busy} onValueChange={changeConfidence} options={confidenceOptions} />
      </Field>
      <Field label={LABEL.reasoning}>
        <TextArea value={values.reasoning} rows={REASONING_ROWS} disabled={busy} onValueChange={changeReasoning} />
      </Field>
      <Button type="submit" variant="primary" className="self-end" disabled={busy}>
        {LABEL.save}
      </Button>
      <StatusRegion>{status}</StatusRegion>
      <AlertRegion>{alert}</AlertRegion>
      {showCurrent}
    </form>
  )
}
