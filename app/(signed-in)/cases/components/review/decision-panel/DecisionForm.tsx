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
import { REJECT_WORDS, RejectStep } from './RejectStep'

import type { ProposalView } from '../../../../../../contract/api/caseDetailApi.types'
import type { CaseId } from '../../../../../../contract/ids/entityIds.types'

/** Props of `DecisionForm`. */
interface DecisionFormProps {
  readonly caseId: CaseId
  readonly proposal: ProposalView
  readonly approveBlockedReason: string | null
  readonly ownProposal: boolean
}

/** Which question the form asks: approve (with an optional note), or why the reader rejects. */
const Step = { Approve: 'approve', Reject: 'reject' } as const

type Step = (typeof Step)[keyof typeof Step]

const SENDING = 'Sending decision…'
const SHOW_CURRENT = 'Show the current proposal'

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
  const label = approveLabel(action)
  const rejectLabel = ownProposal ? REJECT_WORDS.withdraw.verb : REJECT_WORDS.reject.verb
  const status = pending ? SENDING : ''
  const alert = state.type === CaseChangeStateType.Failed ? state.message : ''
  const proposalChanged = state.type === CaseChangeStateType.Failed && state.proposalChanged

  const askWhy = (): void => {
    setStep(Step.Reject)
  }

  const backToApprove = (): void => {
    setStep(Step.Approve)
  }

  const refresh = (): void => {
    router.refresh()
  }

  const stepForm =
    step === Step.Approve ? (
      <ApproveStep
        label={label}
        rejectLabel={rejectLabel}
        blockedReason={approveBlockedReason}
        busy={busy}
        onApprove={approve}
        onReject={askWhy}
      />
    ) : (
      <RejectStep ownProposal={ownProposal} busy={busy} onReject={reject} onCancel={backToApprove} />
    )

  const showCurrent = proposalChanged ? (
    <Button type="button" className="self-start" onClick={refresh}>
      {SHOW_CURRENT}
    </Button>
  ) : null

  return (
    <>
      {stepForm}
      <StatusRegion>{status}</StatusRegion>
      <AlertRegion>{alert}</AlertRegion>
      {showCurrent}
    </>
  )
}
