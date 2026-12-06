import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, within } from 'storybook/test'

import { CaseStatus } from '../../../../../../contract/cases/caseEnums.consts'
import { caseIdSchema } from '../../../../../../contract/ids/entityIds.types'
import { toMinorUnits } from '../../../../../../contract/money/minorUnits'
import { queueRows, queueTabs } from '../../../caseFilters'
import { buildCaseSummary } from '../../detail/caseDetailData'
import { CaseQueueList } from './CaseQueueList'

const COUNTS = { new: 0, processing: 0, needs_review: 3, awaiting_info: 0, escalated: 12, closed: 4 }
const NOW = new Date('2026-03-02T10:22:00.000Z')
const cases = [
  buildCaseSummary(),
  buildCaseSummary({ id: caseIdSchema.parse('case-2'), reference: 'PAY-582BCC0D', amount: toMinorUnits(1_850_000n) }),
  buildCaseSummary({ id: caseIdSchema.parse('case-3'), reference: 'PAY-FD225249', reasonCode: null }),
]

const meta = {
  component: CaseQueueList,
  args: {
    tabs: queueTabs({ status: CaseStatus.NeedsReview }, COUNTS),
    rows: queueRows({ cases, status: CaseStatus.NeedsReview, currentId: 'case-2' }, NOW),
    more: null,
  },
} satisfies Meta<typeof CaseQueueList>

export default meta

type Story = StoryObj<typeof meta>

/** The open case is marked current; each row gives the amount and the reason in words. */
export const WithCurrentCase: Story = {
  play: async ({ canvas }) => {
    const current = canvas.getByRole('link', { name: /PAY-582BCC0D/ })

    await expect(current).toHaveAttribute('aria-current', 'page')
    await expect(within(current).getByText('Account closed, 22m ago')).toBeVisible()
  },
}

/** A longer list: a link to the whole list. */
export const MoreThanOnePage: Story = {
  args: { more: { label: 'All 107 in this list', href: '/cases?status=needs_review' } },
}

/** An empty list. */
export const Empty: Story = {
  args: { tabs: queueTabs({ status: CaseStatus.AwaitingInfo }, COUNTS), rows: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No cases in this list.')).toBeVisible()
  },
}
