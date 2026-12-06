'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { AlertRegion } from '../../../../../components/ui/AlertRegion'
import { Button } from '../../../../../components/ui/Button'
import { StatusRegion } from '../../../../../components/ui/StatusRegion'
import { CaseChangeStateType } from '../../caseChangeState'
import { approveLabel } from '../decision-summary/decisionSummary'
import { useReviewDecision } from '../useReviewDecision'
import { ApproveStep } from './ApproveStep'
import { RejectStep } from './RejectStep'

import type { ProposalView } from '../../../../../../contract/api/caseDetailApi.types'
import type { CaseId } from '../../../../../../contract/ids/entityIds.types'

/** Which question the form asks: approve (with an optional note), or why the reader rejects. */
const Step = { Approve: 'approve', Reject: 'reject' } as const

export type Step = (typeof Step)[keyof typeof Step]

/** Props of `DecisionForm`. */
interface DecisionFormProps {
  readonly caseId: CaseId
  readonly proposal: ProposalView
  readonly approveBlockedReason: string | null
  readonly ownProposal: boolean
}

/** The two steps of deciding, the status while a decision is on its way, and what went wrong if it was refused. */
export function DecisionForm({ caseId, proposal, approveBlockedReason, ownProposal }: DecisionFormProps) {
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
