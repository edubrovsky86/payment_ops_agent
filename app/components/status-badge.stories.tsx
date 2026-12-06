import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { CaseStatus } from '../../contract/cases/case-enums.consts'
import { StatusBadge } from './status-badge'

const meta = {
  component: StatusBadge,
  args: { status: CaseStatus.New },
} satisfies Meta<typeof StatusBadge>

export default meta

type Story = StoryObj<typeof meta>

export const New: Story = {}

export const Processing: Story = { args: { status: CaseStatus.Processing } }

export const NeedsReview: Story = { args: { status: CaseStatus.NeedsReview } }

export const AwaitingInfo: Story = { args: { status: CaseStatus.AwaitingInfo } }

export const Escalated: Story = { args: { status: CaseStatus.Escalated } }

export const Closed: Story = { args: { status: CaseStatus.Closed } }
