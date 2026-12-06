import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'

import { CaseStatus } from '../../../../../../contract/cases/caseEnums.consts'
import { queueTabs } from '../../../caseFilters'
import { QueueTabs } from './QueueTabs'

const COUNTS = { new: 0, processing: 2, needs_review: 107, awaiting_info: 3, escalated: 377, closed: 41 }

const meta = {
  component: QueueTabs,
  args: { tabs: queueTabs({ status: CaseStatus.NeedsReview }, COUNTS) },
} satisfies Meta<typeof QueueTabs>

export default meta

type Story = StoryObj<typeof meta>

/** Each list with its count; the one shown is marked current. */
export const NeedsReviewShown: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Needs review 107' })).toHaveAttribute('aria-current', 'page')
    await expect(canvas.getByRole('link', { name: 'Escalated 377' })).toHaveAttribute('href', '/cases?status=escalated')
  },
}

export const ClosedShown: Story = { args: { tabs: queueTabs({ status: CaseStatus.Closed }, COUNTS) } }
