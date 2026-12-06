import Link from 'next/link'

import { CaseStatus } from '../../../../../contract/cases/caseEnums.consts'
import { withAPersonText } from '../detail/case-narrative/withAPersonText'
import { ActionPanel } from '../review/ActionPanel'
import { CustomerReplyForm } from '../review/CustomerReplyForm'
import { ProposalEditor } from '../proposal-form/proposal-editor/ProposalEditor'

import type { CaseDetail } from '../../../../../contract/api/caseDetailApi.types'

/** The panel's title when there is no fix to approve, by case status. */
const NO_PROPOSAL_TITLE: Readonly<Record<CaseStatus, string>> = {
  [CaseStatus.New]: 'Waiting to be picked up',
  [CaseStatus.Processing]: 'The agent is working on it',
  [CaseStatus.NeedsReview]: 'No fix to approve',
  [CaseStatus.AwaitingInfo]: "Waiting for the customer's reply",
  [CaseStatus.Escalated]: 'Choose a fix',
  [CaseStatus.Closed]: 'Closed',
}

const NEXT_CASE_LINK = 'Go to the next case'

/**
 * What is happening when there is no fix for this reader to decide, and what they can do: choose a fix on an escalated
 * case, record the customer's reply, or move to the next case.
 */
export function NoProposalPanel({ detail, nextHref }: { detail: CaseDetail; nextHref: string | null }) {
  const { summary, proposal } = detail
  const title = NO_PROPOSAL_TITLE[summary.status]
  const withAPerson = withAPersonText(detail)
  const escalated = summary.status === CaseStatus.Escalated
  const awaitingInfo = summary.status === CaseStatus.AwaitingInfo
  const editorKey = proposal?.id ?? 'none'
  const showNext = nextHref !== null && !escalated

  const editor = escalated ? (
    <ProposalEditor
      key={editorKey}
      caseId={summary.id}
      route={summary.route}
      actions={detail.reviewerActions}
      current={proposal}
      rail={summary.rail}
    />
  ) : null

  const replyForm = awaitingInfo ? <CustomerReplyForm caseId={summary.id} /> : null

  const nextLink = showNext ? (
    <Link href={nextHref} className="self-start font-bold">
      {NEXT_CASE_LINK}
    </Link>
  ) : null

  return (
    <ActionPanel title={title}>
      <p>{withAPerson}</p>
      {editor}
      {replyForm}
      {nextLink}
    </ActionPanel>
  )
}
