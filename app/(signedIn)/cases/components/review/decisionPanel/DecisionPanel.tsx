'use client'

import { useState } from 'react'

import { Button } from '../../../../../components/ui/Button'
import { Dialog } from '../../../../../components/ui/Dialog'
import { Quote } from '../../../../../components/ui/Quote'
import { type FixChange } from '../decisionSummary/fixChanges'
import { type PostingLine } from '../decisionSummary/postingLines'
import { ActionPanel } from '../ActionPanel'
import { ProposalEditor } from '../../proposalForm/proposalEditor/ProposalEditor'
import { Changes } from './Changes'
import { DecisionForm } from './DecisionForm'
import { Postings } from './Postings'

import type { ProposalView } from '../../../../../../contract/api/caseDetailApi.types'
import type { CaseRoute, FixAction } from '../../../../../../contract/cases/case.enums'
import type { CaseId } from '../../../../../../contract/ids/entityIds.types'
import type { RailName } from '../../../../../../contract/rails/railTypes'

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

const EDIT_TITLE = 'Change the proposed fix'
const EDIT_LABEL = 'Edit'
const MESSAGE_CAPTION = 'The message approving sends to the customer.'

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
  // While a save is on its way the dialog stays open, so the editor keeps the save's state and idempotency key.
  const [saving, setSaving] = useState(false)
  const hasPostings = wording.postings.length > 0
  const hasChanges = wording.changes.length > 0

  const closeEditor = (): void => {
    setEditing(false)
  }

  const changeEditing = (open: boolean): void => {
    if (!saving) setEditing(open)
  }

  const editDialog = (
    <Dialog
      title={EDIT_TITLE}
      open={editing}
      onOpenChange={changeEditing}
      trigger={<Button type="button">{EDIT_LABEL}</Button>}
    >
      <ProposalEditor
        // A new proposal (after a refused edit's refresh) starts the editor again from it.
        key={proposal.id}
        caseId={caseId}
        route={edit.route}
        actions={edit.actions}
        current={proposal}
        rail={edit.rail}
        onSaved={closeEditor}
        onSavingChange={setSaving}
      />
    </Dialog>
  )

  const postings = hasPostings ? <Postings postings={wording.postings} /> : null

  const changes = hasChanges ? <Changes changes={wording.changes} /> : null

  const customerMessage = wording.customerMessage ? (
    <Quote caption={MESSAGE_CAPTION}>{wording.customerMessage}</Quote>
  ) : null

  const approvals = wording.approvals ? <p>{wording.approvals}</p> : null

  return (
    <ActionPanel title={wording.title} subtitle={wording.proposedBy} action={editDialog}>
      {postings}
      {changes}
      {customerMessage}
      {approvals}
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
