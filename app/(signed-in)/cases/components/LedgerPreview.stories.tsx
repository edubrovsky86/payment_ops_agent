import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { PolicyDecisionType } from '../../../../contract/gateway/policyDecision'
import { buildCaseDetail } from './caseDetailData'
import { LedgerPreview } from './LedgerPreview'

const meta = {
  component: LedgerPreview,
  args: { preview: buildCaseDetail().ledgerPreview! },
} satisfies Meta<typeof LedgerPreview>

export default meta

type Story = StoryObj<typeof meta>

export const Allowed: Story = {}

export const Blocked: Story = {
  args: {
    preview: buildCaseDetail({
      policy: { type: PolicyDecisionType.PolicyBlocked, reason: 'The amount is above the return limit' },
    }).ledgerPreview!,
  },
}

export const AllowedDark: Story = { ...Allowed, globals: { colorScheme: 'dark' } }

export const BlockedDark: Story = { ...Blocked, globals: { colorScheme: 'dark' } }
