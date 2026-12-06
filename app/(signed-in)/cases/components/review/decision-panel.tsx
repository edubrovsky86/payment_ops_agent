'use client'

import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import { MAX_REVIEW_NOTE_LENGTH } from '../../../../../contract/api/case-action-api'
import { accountNumberGroups } from '../../../../components/labels/account-number'
import { MoneyText } from '../../../../components/money-text'
import { AlertRegion } from '../../../../components/ui/alert-region'
import { Button } from '../../../../components/ui/button'
import { Dialog } from '../../../../components/ui/dialog'
import { Field } from '../../../../components/ui/field'
import { TextArea } from '../../../../components/ui/form-controls'
import { Quote } from '../../../../components/ui/quote'
import { StatusRegion } from '../../../../components/ui/status-region'
import { CaseChangeStateType } from '../case-change-state'
import { approveLabel, PostingDirection, type FixChange, type PostingLine } from './decision-summary'
import { useReviewDecision } from './use-review-decision'
import { ActionPanel } from './action-panel'
import { ProposalEditor } from '../proposal-form/proposal-editor'

import type { ProposalView } from '../../../../../contract/api/case-detail-api'
import type { CaseRoute, FixAction } from '../../../../../contract/cases/case-enums'
import type { CaseId } from '../../../../../contract/ids/entity-ids'
import type { RailName } from '../../../../../contract/rails/rail-types'

/** The words that describe the proposal, from `decisionSummary`. */
export interface DecisionWording {
  /** The fix as a sentence: `Return 18,500.00 EUR to Bluebird SAS`. */
  readonly title: string
  readonly proposedBy: string
  readonly postings: readonly PostingLine[]
  /** What the fix changes (a resend's new account), shown before approving. */
  readonly changes: readonly FixChange[]
  /** The message approving sends to the customer (a request for information), or null. */
  readonly customerMessage: string | null
  /** How far the approvals are, or null when policy blocks the fix. */
  readonly approvals: string | null
}

/** Props of `DecisionPanel`. */
export interface DecisionPanelProps {
  readonly caseId: CaseId
  readonly proposal: ProposalView
  readonly wording: DecisionWording
  /** Why the reader can't approve (policy, own proposal, approved already), or null when they can. */
  readonly approveBlockedReason: string | null
  /** The reader wrote the proposal, so rejecting it withdraws it. */
  readonly ownProposal: boolean
  /** What the editor behind Edit needs: anyone who can decide a proposal may also change it. */
  readonly edit: { readonly route: CaseRoute; readonly actions: readonly FixAction[]; readonly rail: RailName }
}

/** Which question the form asks: approve (with an optional note), or why the reader rejects. */
const Step = { Approve: 'approve', Reject: 'reject' } as const

type Step = (typeof Step)[keyof typeof Step]

/** Props of `DecisionForm`. */
interface DecisionFormProps {
  readonly caseId: CaseId
  readonly proposal: ProposalView
  readonly approveBlockedReason: string | null
  readonly ownProposal: boolean
}

/** Props of `ApproveStep`. */
interface ApproveStepProps {
  readonly label: string
  readonly rejectLabel: string
  readonly blockedReason: string | null
  readonly busy: boolean
  readonly onApprove: (note: string) => void
  readonly onReject: () => void
}

/** Props of `RejectStep`. */
interface RejectStepProps {
  readonly ownProposal: boolean
  readonly busy: boolean
  readonly onReject: (reason: string) => void
  readonly onCancel: () => void
}

/** Visible lines of the optional note and of the required reason. */
const NOTE_ROWS = 2
const REASON_ROWS = 3

/** Words for each side of a posting. */
const DIRECTION_LABEL: Record<PostingDirection, string> = {
  [PostingDirection.Leaves]: 'Leaves',
  [PostingDirection.Enters]: 'Enters',
}

/** What leaves which account and what enters which. */
function Postings({ postings }: { postings: readonly PostingLine[] }) {
  return (
    <dl aria-label="What the fix posts" className="grid grid-cols-postings gap-x-3 gap-y-1 border-y border-border py-3">
      {postings.map((line) => (
        <div key={`${line.direction}-${line.account}`} className="col-span-3 grid grid-cols-subgrid">
          <dt className="text-muted">{DIRECTION_LABEL[line.direction]}</dt>
          <dd>{line.account}</dd>
          <dd className="text-end">
            <MoneyText money={{ amount: line.amount, currency: line.currency }} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** An account number in its printed groups, or plain text. */
function ChangeValue({ value, isAccount }: { value: string; isAccount: boolean }) {
  if (!isAccount) return <>{value}</>

  return (
    <span className="inline-flex flex-wrap gap-x-2 font-mono">
      {accountNumberGroups(value).map((group, index) => (
        // Groups repeat ("0000") and never reorder within one account, so their position is part of the key.
        <span key={`${index}-${group}`}>{group}</span>
      ))}
    </span>
  )
}

/** The details the fix corrects, each with what it replaces. */
function Changes({ changes }: { changes: readonly FixChange[] }) {
  return (
    <dl aria-label="What the fix changes" className="flex flex-col gap-2">
      {changes.map((change) => (
        <div key={change.label}>
          <dt className="text-sm text-muted">New {change.label.toLowerCase()}</dt>
          <dd>
            <ChangeValue value={change.value} isAccount={change.isAccount} />
          </dd>
          {change.was ? (
            <dd className="text-sm text-muted">
              Was <ChangeValue value={change.was} isAccount={change.isAccount} />
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  )
}

/** The first step: an optional note, Reject (which asks why next) and Approve. */
function ApproveStep({ label, rejectLabel, blockedReason, busy, onApprove, onReject }: ApproveStepProps) {
  const [note, setNote] = useState('')
  const blockedId = useId()

  return (
    <form aria-label="Approve" action={() => onApprove(note.trim())} className="flex flex-col gap-4">
      <Field label="Note (optional)">
        <TextArea
          value={note}
          onValueChange={setNote}
          rows={NOTE_ROWS}
          maxLength={MAX_REVIEW_NOTE_LENGTH}
          disabled={busy}
        />
      </Field>
      {blockedReason ? (
        <p id={blockedId} className="text-sm">
          {blockedReason}
        </p>
      ) : null}
      <div className="grid grid-cols-3 gap-3">
        <Button type="button" disabled={busy} onClick={onReject}>
          {rejectLabel}
        </Button>
        <Button
          type="submit"
          variant="primary"
          className="col-span-2"
          disabled={busy || blockedReason !== null}
          aria-describedby={blockedReason ? blockedId : undefined}
        >
          {label}
        </Button>
      </div>
    </form>
  )
}

/** The second step of rejecting: why (required), then Cancel or the final Reject. */
function RejectStep({ ownProposal, busy, onReject, onCancel }: RejectStepProps) {
  const [reason, setReason] = useState('')
  const hintId = useId()
  const verb = ownProposal ? 'Withdraw' : 'Reject'

  return (
    <form aria-label={verb} action={() => onReject(reason.trim())} className="flex flex-col gap-4">
      <Field
        label={ownProposal ? 'Why are you withdrawing it?' : 'Why are you rejecting this?'}
        hint={{ id: hintId, text: 'Required. The case moves to Escalated, so someone can choose a different fix.' }}
      >
        <TextArea
          value={reason}
          onValueChange={setReason}
          rows={REASON_ROWS}
          maxLength={MAX_REVIEW_NOTE_LENGTH}
          disabled={busy}
          // The question replaces the buttons the reader just used, so their focus moves to it.
          // eslint-disable-next-line jsx-a11y/no-autofocus -- focus follows the step the reader chose
          autoFocus
        />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Button type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="danger"
          className="col-span-2"
          disabled={busy || reason.trim() === ''}
          aria-describedby={hintId}
        >
          {verb}
        </Button>
      </div>
    </form>
  )
}

/** The two steps of deciding, the status while a decision is on its way, and what went wrong if it was refused. */
function DecisionForm({ caseId, proposal, approveBlockedReason, ownProposal }: DecisionFormProps) {
  const action = proposal.proposal.action
  const { state, pending, approve, reject } = useReviewDecision({
    caseId,
    proposalId: proposal.id,
    action,
    ownProposal,
  })
  const router = useRouter()
  const [step, setStep] = useState<Step>(Step.Approve)
  const busy = pending || state.type === CaseChangeStateType.Decided

  return (
    <>
      {step === Step.Approve ? (
        <ApproveStep
          label={approveLabel(action)}
          rejectLabel={ownProposal ? 'Withdraw' : 'Reject'}
          blockedReason={approveBlockedReason}
          busy={busy}
          onApprove={approve}
          onReject={() => setStep(Step.Reject)}
        />
      ) : (
        <RejectStep ownProposal={ownProposal} busy={busy} onReject={reject} onCancel={() => setStep(Step.Approve)} />
      )}
      <StatusRegion>{pending ? 'Sending decision…' : ''}</StatusRegion>
      <AlertRegion>{state.type === CaseChangeStateType.Failed ? state.message : ''}</AlertRegion>
      {state.type === CaseChangeStateType.Failed && state.proposalChanged ? (
        <Button type="button" className="self-start" onClick={() => router.refresh()}>
          Show the current proposal
        </Button>
      ) : null}
    </>
  )
}

/**
 * Decide the proposal on screen: what the fix does to the money and what it changes, how far its approvals are, then
 * approve with an optional note, or reject in a second step that asks why. The decision names the proposal, so one
 * that changed meanwhile is refused. The panel stays mounted when a new proposal arrives, so focus returns to Edit
 * after a save; only its form starts again.
 */
export function DecisionPanel({
  caseId,
  proposal,
  wording,
  approveBlockedReason,
  ownProposal,
  edit,
}: DecisionPanelProps) {
  const [editing, setEditing] = useState(false)

  return (
    <ActionPanel
      title={wording.title}
      subtitle={wording.proposedBy}
      action={
        <Dialog
          title="Change the proposed fix"
          open={editing}
          onOpenChange={setEditing}
          trigger={<Button type="button">Edit</Button>}
        >
          <ProposalEditor
            caseId={caseId}
            route={edit.route}
            actions={edit.actions}
            current={proposal}
            rail={edit.rail}
            onSaved={() => setEditing(false)}
          />
        </Dialog>
      }
    >
      {wording.postings.length > 0 ? <Postings postings={wording.postings} /> : null}
      {wording.changes.length > 0 ? <Changes changes={wording.changes} /> : null}
      {wording.customerMessage ? (
        <Quote caption="The message approving sends to the customer.">{wording.customerMessage}</Quote>
      ) : null}
      {wording.approvals ? <p>{wording.approvals}</p> : null}
      <DecisionForm
        // A new proposal starts the form again: first step, empty note, no old outcome.
        key={proposal.id}
        caseId={caseId}
        proposal={proposal}
        approveBlockedReason={approveBlockedReason}
        ownProposal={ownProposal}
      />
    </ActionPanel>
  )
}
