'use client'

import { useState } from 'react'
import { Button } from '../../../../../components/ui/button'
import { Dialog } from '../../../../../components/ui/dialog'
import { Quote } from '../../../../../components/ui/quote'
import { ActionPanel } from '../action-panel'
import { ProposalEditor } from '../../proposal-form/proposal-editor/proposal-editor'
import { Postings } from './postings'
import { Changes } from './changes'
import { DecisionForm } from './decision-form'

import type { ProposalView } from '../../../../../../contract/api/case-detail-api.types'
import type { CaseRoute, FixAction } from '../../../../../../contract/cases/case-enums.consts'
import type { CaseId } from '../../../../../../contract/ids/entity-ids.types'
import type { RailName } from '../../../../../../contract/rails/rail-types'

import type { FixChange } from '../decision-summary/fix-changes'
import type { PostingLine } from '../decision-summary/posting-lines'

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
