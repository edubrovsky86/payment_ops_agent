import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { AuditDecision, FixAction } from '../../../../../../contract/cases/caseEnums.consts'
import { AuditTrail } from './AuditTrail'

const meta = {
  component: AuditTrail,
  args: {
    entries: [
      {
        at: '2026-03-02T10:00:00.000Z',
        actor: 'system',
        event: 'case_opened',
        action: null,
        decision: AuditDecision.Allowed,
        reason: 'Case opened on route rules',
      },
      {
        at: '2026-03-02T10:00:02.000Z',
        actor: 'rules',
        event: 'proposal_submitted',
        action: FixAction.ReturnToSender,
        decision: AuditDecision.Allowed,
        reason: 'Within limit. Approvals required: 1',
      },
      {
        at: '2026-03-02T10:05:00.000Z',
        actor: 'Ana',
        event: 'approval_blocked',
        action: FixAction.ReturnToSender,
        decision: AuditDecision.Blocked,
        reason: 'The author of a proposal cannot approve it',
      },
    ],
  },
} satisfies Meta<typeof AuditTrail>

export default meta

type Story = StoryObj<typeof meta>

/** Who did what, in words; a blocked decision is marked. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Proposal submitted, Return to sender.', { exact: false })).toBeVisible()
    await expect(canvas.getByText('Blocked:')).toBeVisible()
  },
}
