import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { ApprovalDecision } from '../../../../contract/gateway/proposal'
import { buildCaseDetail } from './caseDetailData'
import { ApprovalProgress } from './ApprovalProgress'

const meta = {
  component: ApprovalProgress,
  args: { view: buildCaseDetail().proposal! },
} satisfies Meta<typeof ApprovalProgress>

export default meta

type Story = StoryObj<typeof meta>

export const NoApprovalsYet: Story = {}

/** A large amount needs two reviewers; one has approved. */
export const OneOfTwo: Story = {
  args: {
    view: buildCaseDetail({
      approvalsRequired: 2,
      approvals: [{ reviewer: 'Ana', decision: ApprovalDecision.Approve, note: null, at: '2026-03-02T10:05:00.000Z' }],
    }).proposal!,
  },
}
